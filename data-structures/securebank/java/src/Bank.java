/** Banking engine: accounts in a hash table, requests in a queue,
 *  applied transactions on a stack for undo. */
public class Bank {
    private final HashTable<Account> accounts = new HashTable<>(16);
    private final ArrayQueue<Transaction> pending = new ArrayQueue<>(8);
    private final LinkedStack<Transaction> history = new LinkedStack<>();
    final FraudDetector detector = new FraudDetector();

    public void openAccount(String id, String owner, long balance) {
        accounts.put(id, new Account(id, owner, balance));
    }

    public Account account(String id) { return accounts.get(id); }
    public String[] accountIds() { return accounts.keys(); }
    public void submit(Transaction tx) { pending.enqueue(tx); }
    public int pendingCount() { return pending.size(); }
    public int historySize() { return history.size(); }

    /** Takes the oldest request, scores it, applies it unless blocked. */
    public Transaction processNext() {
        Transaction tx = pending.dequeue();          // FIFO: oldest first
        if (tx == null) return null;
        tx.risk = detector.assess(tx);
        if (tx.risk.verdict.equals("BLOCK")) {
            tx.status = "BLOCKED";
            return tx;
        }
        String error = move(tx, +1);
        if (error != null) { tx.status = "FAILED: " + error; return tx; }
        tx.status = tx.risk.verdict.equals("FLAG") ? "FLAGGED" : "DONE";
        history.push(tx);                            // remember for undo
        return tx;
    }

    /** Reverses the most recent applied transaction (LIFO). */
    public String undoLast() {
        Transaction tx = history.pop();
        if (tx == null) return "nothing to undo";
        String error = move(tx, -1);
        if (error != null) {
            history.push(tx);   // keep it, undo failed
            return error;
        }
        tx.status = "UNDONE";
        return null;
    }

    // dir = +1 applies the transaction, dir = -1 reverses it
    private String move(Transaction tx, int dir) {
        Account from = tx.from == null ? null : accounts.get(tx.from);
        Account to = tx.to == null ? null : accounts.get(tx.to);
        if ((tx.from != null && from == null) || (tx.to != null && to == null))
            return "unknown account";
        Account payer = dir > 0 ? from : to, payee = dir > 0 ? to : from;
        if (payer != null && payer.balance < tx.amount)
            return dir > 0 ? "insufficient funds" : "money already spent";
        if (payer != null) payer.balance -= tx.amount;
        if (payee != null) payee.balance += tx.amount;
        return null;
    }
}
