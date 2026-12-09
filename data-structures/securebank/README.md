# SecureBank

Banking transaction management (topic 8) and real-time cyberattack detection (topic 3) in one project.
Data Structures term project, Atlas University, Section 2, Group 2.

Team: Dhafer Hamza Sfaxi (240504529), Phoo Thet Chal (240504505).

Every request a customer sends is also a possible attack, so each one goes through the same pipeline:

```
request -> Queue -> Fraud detector -> Bank -> History stack
                    (Trie, Trie,      (Hash table
                     Hash table +      of accounts)
                     Queue, Graph)
```

| Need | Data structure | Cost |
|---|---|---|
| Process requests in arrival order | Queue on a circular array | enqueue / dequeue O(1) |
| Undo the latest transaction | Stack on a linked list | push / pop O(1) |
| Find an account or an IP's counters | Hash table, separate chaining | get / put O(1) average |
| Check an IP against blocked ranges | Trie (alphabet `0123456789.`) | O(L), L = IP length |
| Find attack patterns in the memo | Trie (printable ASCII) | O(n * m) |
| See which IPs touch which accounts | Graph (adjacency lists) + BFS | O(V + E) |

All structures are written from scratch. No `HashMap`, `ArrayList`, `Map` or `Set`.

## Folder

```
securebank/
  web/        the working prototype (plain HTML + JavaScript, no install)
    index.html  open this
    ds.js       Queue, Stack, HashTable, Trie, Graph
    engine.js   Bank + FraudDetector + demo data
    bench.js    performance comparison
    app.js      screen code only
    uitest.js   click-through test of the page (runs with index.html?test)
    selftest.js automatic checks of the engine (needs Node.js)
  java/src/   the same structures and engine in Java (used on the slides)
  slides/     SecureBank.pptx, a PDF copy, and the script that builds them
```

## Get the code

```bash
git clone https://github.com/dhafer-H-S/atlas-university.git
cd atlas-university/data-structures/securebank
```

All commands below run from this `securebank` folder.

## Run the web app

No server and no install. Open the file in Chrome, Edge, Safari or Firefox:

```bash
open web/index.html
```

On Windows, double-click `web/index.html`.

## Live demo, step by step

1. **Operations** tab: click **Normal day (6)**, then **Process all**. Six requests pass (score below 40).
2. Click **Attack wave (10)**. The queue fills and grows from 8 to 16 slots.
3. Click **Process next** one at a time and read **Last decision**:
   - requests 1-2 from `198.51.100.23` pass;
   - requests 3-5 are **FLAGGED**: the graph shows that IP touching 3, 4, 5 accounts;
   - request 6 is **BLOCKED**: 6 requests in 10 s (queue window) plus 6 accounts (graph);
   - the rest are **BLOCKED** by the tries: blacklisted ranges, SQL injection, XSS.
4. Click **Undo last**: the stack pops the flagged 9,500 TRY transfer and restores both balances.
5. **Threat map** tab: click `198.51.100.23`. BFS numbers every account and IP connected to the attacker.
   Type an IP in **IP lookup** to watch the trie walk, or a payload in **Attack pattern scan**.
6. **Inside the structures** tab: hash table buckets, chains, load factor; trie sizes; Big-O table.
7. **Performance** tab: **Run benchmark** compares hash table vs linear search and trie vs linear scan.

Backup if a click goes wrong during the talk: open `index.html?demo=all&tab=map&bfs=198.51.100.23`
to jump straight to the finished attack with the BFS drawn. `index.html?demo=6` stops after the 6th attack request.

## How to test

There are four ways to test, from quickest to most thorough. Last run on 9 Dec 2026: all passed.

| Test | What it checks | Needs | Result last run |
|---|---|---|---|
| 1. UI test in the browser | the real page: buttons, form, tabs, screen output | a browser | 26/26 passed |
| 2. Engine checks | every data structure and every verdict | Node.js 18+ | all checks passed |
| 3. Java version | the Java code shown on the slides | JDK 17+ | all checks passed |
| 4. By hand | edge cases you try yourself | a browser | see the table below |

### 1. UI test in the browser

The test presses the same buttons a person would, then checks what the screen shows (balances, queue size,
verdicts, alerts, BFS, trie results). It also checks that a memo containing HTML is shown as text and never runs.

Easiest way, with a local web server (Python is already on every Mac):

```bash
cd web
python3 -m http.server 8000
```

Then open <http://localhost:8000/index.html?test> in the browser. Stop the server with `Ctrl+C` when done.

Without a server: open `index.html`, click the address bar, add `?test` at the end of the address, press Enter.

Expected: a box at the bottom right titled **UI TESTS PASSED 26/26** with a green tick on every line.
The tab title says the same. A failed line is marked with a red cross and shows what the screen showed instead.
The test leaves the page in its after-attack state: reload without `?test` for a clean app.

### 2. Engine checks

```bash
cd web
node selftest.js --bench
```

Expected: `selftest: all checks passed`, then the benchmark table. It checks queue wrap-around and growth,
stack order, hash collisions and resizing, trie matching on whole octets, BFS order, form validation,
the verdict and score of all 16 demo requests, that money is never created or lost, and safe undo.

### 3. Java version

Needs a JDK 17 or newer (`javac -version` must work). Tested with OpenJDK 27 from Homebrew.
Homebrew does not put its JDK on the PATH, so on a Mac run the first line once per terminal:

```bash
export PATH=/opt/homebrew/opt/openjdk/bin:$PATH
cd java
javac -d out src/*.java
java -cp out Main
```

It runs the same normal day and attack wave in the console, checks every verdict, does the BFS and the undo,
then prints the benchmark. Expected last line: `All checks passed.`

### 4. By hand

Open `index.html` (no `?test`), use the **New request** form on the **Operations** tab, then **Process next**.

| Try this | Expected |
|---|---|
| IP `999.1.1.1` | red message under the form, nothing queued |
| Amount `-5` or `0` | the browser refuses it, nothing queued |
| Same account in **From** and **To** | "Source and target must be different" |
| Transfer to `ACC-9999` | processed as **FAILED**: Unknown account |
| Withdraw `5000` from `ACC-1003` | **FAILED**: Insufficient funds, balance unchanged |
| Memo `x' OR 1=1 --` | **BLOCKED**, +80 SQL injection |
| IP `203.0.113.7` | **BLOCKED**, +100 blocked range |
| **Undo last** with an empty history | "Nothing to undo" |
| 6 requests from one IP to 6 accounts | 3rd to 5th **FLAGGED**, 6th **BLOCKED** |

## Rebuild the slides (optional)

```bash
cd slides
python3 build_deck.py
```

The code on the slides is read straight from `java/src`, so slides and code never disagree.

## Notes

- All names, accounts and IPs are made up. Attacker IPs come from the documentation-only ranges
  `198.51.100.0/24` and `203.0.113.0/24`.
- Amounts are whole TRY (`long` in Java) to avoid floating-point rounding.
- Limits: data lives in memory only; the memo scan is O(n * m) (Aho-Corasick would make it O(n));
  the rules are fixed thresholds, not machine learning.
