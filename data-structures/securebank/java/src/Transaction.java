public class Transaction {
    public enum Type { DEPOSIT, WITHDRAW, TRANSFER }

    private static int nextId = 1;

    public final String id;
    public final Type type;
    public final String from, to;   // DEPOSIT has no "from", WITHDRAW no "to"
    public final long amount;
    public final String ip, memo;
    public final double t;          // arrival time in seconds
    public String status = "PENDING";
    public FraudDetector.Risk risk;

    public Transaction(Type type, String from, String to, long amount,
                       String ip, String memo, double t) {
        // trust boundary: reject malformed requests before they enter the queue
        if (type != Type.DEPOSIT && from == null)
            throw new IllegalArgumentException("source account missing");
        if (type != Type.WITHDRAW && to == null)
            throw new IllegalArgumentException("target account missing");
        if (from != null && from.equals(to))
            throw new IllegalArgumentException("same source and target");
        if (amount <= 0) throw new IllegalArgumentException("amount must be > 0");
        if (!isValidIp(ip)) throw new IllegalArgumentException("bad IP: " + ip);
        this.id = String.format("T%03d", nextId++);
        this.type = type;
        this.from = type == Type.DEPOSIT ? null : from;
        this.to = type == Type.WITHDRAW ? null : to;
        this.amount = amount;
        this.ip = ip;
        this.memo = memo == null ? "" : memo;
        this.t = t;
    }

    static boolean isValidIp(String ip) {
        if (ip == null) return false;
        String[] parts = ip.split("\\.", -1);
        if (parts.length != 4) return false;
        for (String p : parts) {
            if (p.isEmpty() || p.length() > 3) return false;
            for (int i = 0; i < p.length(); i++)
                if (!Character.isDigit(p.charAt(i))) return false;
            if (Integer.parseInt(p) > 255) return false;
        }
        return true;
    }

    @Override
    public String toString() {
        return id + " " + type + " " + amount + " " + (from == null ? "" : from)
                + "->" + (to == null ? "" : to) + " from " + ip;
    }
}
