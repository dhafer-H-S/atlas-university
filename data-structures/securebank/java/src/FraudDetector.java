/** Scores every request before the bank applies it. */
public class FraudDetector {
    static final int WINDOW_SEC = 10, MAX_PER_WINDOW = 5;
    static final int MAX_ACCOUNTS_PER_IP = 3, BLOCK_AT = 70, FLAG_AT = 40;
    static final long LARGE_AMOUNT = 10_000;

    public static class Risk {
        public int score;
        public String verdict;
        public final StringBuilder reasons = new StringBuilder();

        void add(int points, String why) {
            score += points;
            reasons.append('+').append(points).append(' ').append(why).append("; ");
        }
    }

    private static class IpStats {
        final ArrayQueue<Double> window = new ArrayQueue<>(8); // arrival times
    }

    private final Trie blacklist = new Trie("0123456789.");
    private final Trie signatures = new Trie(printableAscii());
    private final HashTable<IpStats> ipStats = new HashTable<>(16);
    final Graph graph = new Graph();

    private static String printableAscii() {
        StringBuilder sb = new StringBuilder();
        for (char c = 32; c < 127; c++) sb.append(c);
        return sb.toString();
    }

    public void blockRange(String prefix, String label) {
        blacklist.insert(prefix.endsWith(".") ? prefix : prefix + ".", label);
    }

    public void addSignature(String pattern, String label) {
        signatures.insert(pattern.toLowerCase(), label);
    }

    public Risk assess(Transaction tx) {
        Risk r = new Risk();
        // 1. Trie: is the IP inside a blocked range?          O(L)
        String range = blacklist.matchAt(tx.ip + ".", 0);
        if (range != null) r.add(100, "blocked range: " + range);
        // 2. Trie: attack pattern anywhere in the memo?       O(n * m)
        String sig = signatures.findIn(tx.memo.toLowerCase());
        if (sig != null) r.add(80, "attack pattern: " + sig);
        // 3. Hash table + queue: sliding 10-second window per IP
        IpStats s = ipStats.get(tx.ip);
        if (s == null) { s = new IpStats(); ipStats.put(tx.ip, s); }
        s.window.enqueue(tx.t);
        while (s.window.peek() <= tx.t - WINDOW_SEC) s.window.dequeue();
        if (s.window.size() > MAX_PER_WINDOW)
            r.add(40, "burst of " + s.window.size() + " requests");
        // 4. Graph: how many different accounts does this IP touch?
        graph.addEdge(tx.ip, tx.from != null ? tx.from : tx.to);
        if (tx.from != null && tx.to != null) graph.addEdge(tx.from, tx.to);
        int linked = graph.degree(tx.ip);
        if (linked >= MAX_ACCOUNTS_PER_IP)
            r.add(40, "IP linked to " + linked + " accounts");
        // 5. Simple amount rule
        if (tx.amount >= LARGE_AMOUNT) r.add(20, "large amount");

        r.verdict = r.score >= BLOCK_AT ? "BLOCK"
                  : r.score >= FLAG_AT ? "FLAG" : "ALLOW";
        return r;
    }
}
