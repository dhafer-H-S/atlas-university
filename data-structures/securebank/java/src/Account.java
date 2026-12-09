public class Account {
    public final String id;
    public final String owner;
    public long balance;   // whole TRY, so no floating-point rounding

    public Account(String id, String owner, long balance) {
        this.id = id;
        this.owner = owner;
        this.balance = balance;
    }
}
