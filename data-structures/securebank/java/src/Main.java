/** Console demo + self-check + benchmark for SecureBank.
 *  Compile and run from the java folder:
 *    javac -d out src/*.java && java -cp out Main            */
public class Main {
    static double clock = 0;
    static int failures = 0;

    static void check(boolean ok, String what) {
        if (!ok) { failures++; System.out.println("  CHECK FAILED: " + what); }
    }

    static Transaction tx(Transaction.Type type, String from, String to,
                          long amount, String ip, String memo, double dt) {
        clock += dt;
        return new Transaction(type, from, to, amount, ip, memo, clock);
    }

    public static void main(String[] args) {
        Bank bank = new Bank();
        bank.openAccount("ACC-1001", "Ayse Demir", 12500);
        bank.openAccount("ACC-1002", "Mehmet Kaya", 4200);
        bank.openAccount("ACC-1003", "Elif Sahin", 860);
        bank.openAccount("ACC-1004", "Can Yildiz", 30000);
        bank.openAccount("ACC-1005", "Zeynep Arslan", 2750);
        bank.openAccount("ACC-1006", "Omar Haddad", 9100);
        FraudDetector d = bank.detector;
        d.blockRange("203.0.113", "botnet range from threat feed");
        d.blockRange("185.220.101", "anonymizer exit nodes");
        d.blockRange("192.0.2.66", "reported phishing host");
        d.addSignature("' or 1=1", "SQL injection");
        d.addSignature("union select", "SQL injection");
        d.addSignature("drop table", "SQL injection");
        d.addSignature("<script", "Cross-site scripting");
        d.addSignature("javascript:", "Cross-site scripting");
        d.addSignature("../", "Path traversal");
        d.addSignature("${jndi:", "Log4Shell");
        d.addSignature("; rm -rf", "Command injection");

        Transaction.Type DEP = Transaction.Type.DEPOSIT;
        Transaction.Type WIT = Transaction.Type.WITHDRAW;
        Transaction.Type TRA = Transaction.Type.TRANSFER;
        String atk = "198.51.100.23";

        // a normal day, then an attack wave
        Transaction[] requests = {
            tx(DEP, null, "ACC-1001", 2500, "88.241.17.32", "Salary December", 3),
            tx(TRA, "ACC-1001", "ACC-1003", 300, "88.241.17.32", "Rent share", 3),
            tx(WIT, "ACC-1002", null, 400, "78.172.40.9", "ATM Kadikoy", 3),
            tx(TRA, "ACC-1004", "ACC-1006", 15000, "95.10.220.4", "Car", 3),
            tx(DEP, null, "ACC-1005", 750, "31.223.8.77", "Invoice 114", 3),
            tx(TRA, "ACC-1006", "ACC-1002", 120, "46.1.90.15", "Dinner", 3),
            tx(WIT, "ACC-1001", null, 900, atk, "cash", 0.5),
            tx(WIT, "ACC-1002", null, 800, atk, "cash", 0.5),
            tx(TRA, "ACC-1003", "ACC-1006", 500, atk, "gift", 0.5),
            tx(WIT, "ACC-1005", null, 1200, atk, "cash", 0.5),
            tx(TRA, "ACC-1004", "ACC-1006", 9500, atk, "payment", 0.5),
            tx(WIT, "ACC-1006", null, 3000, atk, "cash", 0.5),
            tx(TRA, "ACC-1004", "ACC-1002", 5000, "203.0.113.50", "loan", 3),
            tx(TRA, "ACC-1002", "ACC-1005", 50, "88.241.90.4",
               "invoice' OR 1=1 --", 3),
            tx(DEP, null, "ACC-1003", 10, "78.172.3.3",
               "<script>alert('pwned')</script>", 3),
            tx(WIT, "ACC-1001", null, 50, "185.220.101.7", "atm", 3),
        };
        for (Transaction t : requests) bank.submit(t);
        System.out.println("Queued " + bank.pendingCount() + " requests\n");

        String[] expected = {
            "DONE", "DONE", "DONE", "DONE", "DONE", "DONE",
            "DONE", "DONE", "FLAGGED", "FLAGGED", "FLAGGED", "BLOCKED",
            "BLOCKED", "BLOCKED", "BLOCKED", "BLOCKED" };
        for (int i = 0; i < expected.length; i++) {
            Transaction t = bank.processNext();
            System.out.printf("%-48s %-8s score %3d  %s%n", t, t.status,
                              t.risk.score, t.risk.reasons);
            check(t.status.equals(expected[i]), t.id + " expected " + expected[i]);
        }

        // BFS: everything connected to the attacker's IP
        ArrayQueue<String> reach = d.graph.bfs(atk);
        System.out.print("\nBFS from " + atk + " reaches " + reach.size() + ":");
        while (!reach.isEmpty()) System.out.print(" " + reach.dequeue());
        System.out.println();
        check(d.graph.degree(atk) == 6, "attacker linked to 6 accounts");

        // undo the last applied (flagged) transfer of 9,500
        long before = bank.account("ACC-1004").balance;
        check(bank.undoLast() == null, "undo succeeds");
        check(bank.account("ACC-1004").balance == before + 9500, "undo restores");
        System.out.println("Undo: ACC-1004 back to "
                           + bank.account("ACC-1004").balance);

        // data-structure unit checks
        HashTable<Integer> h = new HashTable<>(4);
        h.put("Aa", 1); h.put("BB", 2); h.put("Aa", 3); // "Aa","BB" collide
        check(h.get("Aa") == 3 && h.get("BB") == 2, "collision handling");
        ArrayQueue<Integer> q = new ArrayQueue<>(2);
        for (int i = 1; i <= 5; i++) q.enqueue(i);
        check(q.dequeue() == 1 && q.size() == 4, "queue grows, stays FIFO");
        Trie ipTrie = new Trie("0123456789.");
        ipTrie.insert("203.0.113.", "x");
        check(ipTrie.matchAt("203.0.113.9.", 0) != null, "trie hit");
        check(ipTrie.matchAt("203.0.11.9.", 0) == null, "trie whole octets");

        benchmark();
        System.out.println(failures == 0 ? "\nAll checks passed."
                                         : "\n" + failures + " checks FAILED");
    }

    /** Hash table vs linear array, Trie vs linear prefix scan. */
    static void benchmark() {
        System.out.println("\nBenchmark (microseconds per lookup)");
        for (int n : new int[] {1_000, 10_000, 100_000}) {
            HashTable<Integer> table = new HashTable<>(16);
            String[] ids = new String[n];
            for (int i = 0; i < n; i++) {
                ids[i] = "ACC-" + (100000 + i);
                table.put(ids[i], i);
            }
            int probes = Math.max(50, 20_000_000 / n);
            long sink = 0, t0 = System.nanoTime();
            for (int i = 0; i < 200_000; i++) sink += table.get(ids[(i * 7919) % n]);
            double hash = (System.nanoTime() - t0) / 1e3 / 200_000;
            t0 = System.nanoTime();
            for (int i = 0; i < probes; i++) {
                String key = ids[(i * 7919) % n];
                for (int j = 0; j < n; j++) if (ids[j].equals(key)) { sink += j; break; }
            }
            double linear = (System.nanoTime() - t0) / 1e3 / probes;
            System.out.printf("accounts  n=%,7d  linear %8.3f  hash %6.3f  (%d)%n",
                              n, linear, hash, sink % 10);
        }
        java.util.Random rnd = new java.util.Random(42); // test data only
        for (int n : new int[] {1_000, 10_000, 50_000}) {
            Trie trie = new Trie("0123456789.");
            String[] ranges = new String[n];
            for (int i = 0; i < n; i++) {
                ranges[i] = (1 + rnd.nextInt(254)) + "." + (1 + rnd.nextInt(254))
                          + "." + (1 + rnd.nextInt(254)) + ".";
                trie.insert(ranges[i], ranges[i]);
            }
            String[] ips = new String[2000];
            for (int i = 0; i < ips.length; i++)
                ips[i] = (i % 2 == 1 ? ranges[(i * 31) % n] + (1 + rnd.nextInt(254))
                        : (1 + rnd.nextInt(254)) + "." + (1 + rnd.nextInt(254)) + "."
                          + (1 + rnd.nextInt(254)) + "." + (1 + rnd.nextInt(254))) + ".";
            int probes = Math.max(50, 10_000_000 / n), hits = 0;
            long t0 = System.nanoTime();
            for (int i = 0; i < 200_000; i++)
                if (trie.matchAt(ips[i % ips.length], 0) != null) hits++;
            double fast = (System.nanoTime() - t0) / 1e3 / 200_000;
            t0 = System.nanoTime();
            for (int i = 0; i < probes; i++) {
                String ip = ips[i % ips.length];
                for (int j = 0; j < n; j++) if (ip.startsWith(ranges[j])) { hits++; break; }
            }
            double linear = (System.nanoTime() - t0) / 1e3 / probes;
            System.out.printf("blacklist n=%,7d  linear %8.3f  trie %6.3f  (%d)%n",
                              n, linear, fast, hits % 10);
        }
    }
}
