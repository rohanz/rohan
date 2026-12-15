---
title: "turning 60 million messy shop events into clean tables in about two seconds"
barTitle: "clickstream engine"
summary: "An online shop's logs arrive messy: repeated events, broken lines, mixed date formats, one shopper under several IDs. My Rust program cleans them into two tables, one of each shopper's visits and one of which ad clicks brought those visits in. It handles 60 million events in about two seconds, in a contest where a single wrong row scored nothing. It placed third."
image: /assets/images/og.png
order: 3.5
award: "3rd place · hackathon"
awardEvent: "Builders Buildathon 2026, Shopping Sessions track"
technologies:
  - Rust
  - SIMD
  - Performance Engineering
  - Concurrency
  - Data Pipelines
  - Parquet
---

## the task

An online shop keeps a log of what its visitors do. Every page view, add-to-cart and purchase is a line in a CSV file. Ad clicks are in a second file, and a third says which user IDs belong to the same person, because one shopper might browse on a phone and buy on a laptop.

In the Shopping Sessions track of the Builders Buildathon, these logs were dirty on purpose. Events were duplicated, lines were broken, timestamps came in three formats (some impossible, like February 30), some events arrived too late to count, and linked IDs formed chains hundreds of links long. The job was to clean all of it and group each person's events into visits, called sessions. A new session starts after a gap of more than 30 minutes. Each session is credited to the most recent ad click in the 7 days before it, and the output is two daily tables: one row per shopper per day, and one row per ad campaign per day.

Two things made it hard. The score was the time from start to exit, including reading the files, on a machine with 8 virtual CPUs. And the rules define exactly one right answer: an output that differed by a single row scored nothing. Practice runs used about 20 million events and the final about 60 million.

## the result

The organisers' starter program, written in PySpark, took 168.9 seconds on the practice data. My entry, written in Rust, did the same size of job in 0.665 seconds, and the final's 60 million events in 2.0 seconds. It placed third.

It didn't start that fast. The first version I committed took 1.49 seconds. Each bar below is one change I kept, timed the same way on a machine set up like the scorer's.

<div id="ss-ladder"></div>

Four ideas did most of the work, and none of them needs a systems background to follow.

## four ideas

### sessions without sorting

The obvious way to cut sessions is to sort each person's events by time and look at the gaps. Sorting tens of millions of events is a lot of work, so my engine never sorts them.

Instead it divides time into 30-minute bins. Any two events in the same bin are less than 30 minutes apart, so they must be in the same session. A gap that splits a session can only fall between bins. So each event, in whatever order it arrives, only updates its bin: the earliest time, the latest time and a count. Then the engine walks the occupied bins in order and compares each bin's earliest event with the latest event before it. A gap of 30 minutes or less joins them; anything longer starts a new session.

Try it below. Exactly 30 minutes joins; 30 minutes and one millisecond splits. The panel checks every answer against the sort.

<div id="ss-bins"></div>

The bar for that commit includes a few other changes too, but together they are the biggest drop in the chart above. A unit test runs the bins against sorting on 5,000 random people, including gaps right at the 30-minute edge.

### an exact path behind every fast one

Every shortcut in the engine works only within limits. The fast line reader handles the common shapes of line, timestamps are squeezed into 32 bits, and memory is sized in advance. So each shortcut has an exact, slower path behind it. A line the fast reader can't vouch for goes to a careful one, and if a dataset breaks any of the engine's size limits, the program restarts itself as a plain single-threaded version with no shortcuts at all. On my laptop, that version took 16.9 seconds on 20 million events and produced identical output.

Behind all of it sat an answer key: a slow Python program written straight from the rules, one rule at a time. Every engine version had to match it on 36 official edge-case tests, 33 more written by a reviewer, the organisers' published answer for a 1-million-event set, and six extra generated datasets, with one thread and with eight.

### measuring before changing anything

My laptop has an ARM chip and the scorer used Intel, so I rented an 8-CPU Intel virtual machine set up like the scorer and took every timing there. Each run first checked the output against the answer key and refused to time a wrong one, so a fast but broken version could never look like progress. The timings are medians of several full runs.

Measuring also told me where to look. When I timed the parser one piece at a time, a single lookup into a table shared by all eight threads nearly doubled its time. That finding led to the largest rewrite, which I come back to below.

### a race no test caught

The worst bug wasn't found by any test. A reviewer reading the code found a race: a bug that depends on the timing of two threads. In the code that merges linked IDs, one thread could follow a pointer written by another thread to an ID whose bytes it wasn't yet guaranteed to see. No test ever produced a wrong row from it, and a passing stress test doesn't prove a race is absent. The fix was to make those memory accesses <span class="gloss-term" data-gloss="Memory orderings. A release store guarantees that everything the thread wrote before it is visible to any thread that reads the stored value with an acquire load.">acquire and release</span>, so an ID's bytes are always visible before any pointer to it.

## the details

The rest is for readers who want the engineering. Timings are on the virtual machine with 20 million events unless I say otherwise. That dataset, made with the organisers' public generator, has 26.95 million input lines in about 2 GB. After cleaning, 19.6 million events survive, belonging to 667,563 people, who produce 3.4 million sessions.

### reading the input

Parsing is over half the run: 377 of 709 milliseconds, one commit before the final one. Reading the bytes isn't the slow part. In a separate test, eight threads streamed the event files at about 41 GB/s, so about 50 ms for all of them. The cost is the work done for each of the 27 million lines.

The input files are memory-mapped, meaning the operating system makes each file look like ordinary memory, and cut into chunks of whole lines between 256 KB and 2 MB. Threads take chunks from a shared counter. Small chunks keep the end of the phase short, so no thread is left with a big piece while the other seven wait.

The final parser works in two stages. The first walks the input 64 bytes at a time and compares each byte against comma, newline and quote at once, using <span class="gloss-term" data-gloss="Single instruction, multiple data: one CPU instruction that works on many values at once, here 32 bytes of text compared against a character in one step.">SIMD</span> instructions. The result is a 64-bit integer for each character, with one bit per byte. Checking that a line has seven fields, and that quotes only wrap whole fields, becomes arithmetic on those integers instead of a decision per byte. The second stage takes batches of up to 48 lines whose fields are already located and decodes them.

User IDs become integer keys. An ID of up to nine plain characters is packed into one 64-bit number that sorts in the same order as the text, so finding a person's smallest ID is an integer comparison. IDs with a 32-digit hex suffix keep their exact 128-bit value, and anything else is compared byte by byte. A hash is never trusted to say two IDs are the same. The parser also asks the CPU to load input 256 bytes ahead of the line it is working on, which cut its time by 16 to 19% in my parser tests.

### nothing shared between threads

Each thread writes only into its own large block of memory. Every line becomes one or more 16-byte records, appended to streams split by partition: events and clicks by a hash of the user ID, and a duplicate-checking log by a hash of the event ID. With 512 partitions of each kind at 20 million events, a later phase can take one partition and find everything it needs, from all eight threads, without coordinating with anyone.

The first engines didn't work this way. The parser looked up every user ID in one table shared by all threads, which gave each ID its person. Measured on its own, that lookup took the parser from 0.38 s to 0.74 s: about 1.3 million IDs, looked up 21 million times by eight threads. A small cache in front of it caught only 2 to 4% of lookups and made things slower, so the shared table had to go. The rewrite moved person lookup after parsing, one partition at a time, in a table of a few thousand IDs. It saved 39 ms at 20 million events and 186 ms at 60 million.

### removing duplicates

Between 2 and 4% of events appear more than once. For each event ID, the copy with the earliest ingest time wins, even if that copy is invalid, in which case the event is dropped. So the engine keeps every copy until this step is done.

Most event IDs appear only once, and sending all 21 million records through an exact table would waste most of the work. So each partition first makes a pass with two small arrays of bits. Each ID hashes to one bit: the first array records that the bit was seen, the second that it was seen again. Only IDs whose bit was seen twice go to the exact table, which compares full IDs. That is 2.7 million candidates out of 21 million, and 852,574 losing copies, which are marked in a bitmap that later phases check.

### putting people together

A person is a set of linked IDs, named by the smallest of them. The 884,898 link pairs are merged with a <span class="gloss-term" data-gloss="A data structure that keeps track of which items belong to the same group. Joining two groups and asking which group an item is in are both close to constant time.">union-find</span>. Whichever thread finishes the last chunk of the link files runs it, while the others keep parsing events, so it needs no extra thread.

People are then assembled in two passes over the user partitions. The first pass groups each ID's events without sorting: count how many each ID has, turn the counts into starting positions, and copy each event straight to its slot. An ID that no link mentions is already a whole person, which covers most people, so it is finished right there. A linked ID forwards a compact summary to the partition that owns its person: 1.04 million of these at 20 million events. The second pass joins each linked person's pieces and finishes them the same way. Partitions are handed out largest first, because the generator makes a few people with huge histories, and starting one of those last would leave seven threads waiting.

Ad credit uses integers too. For most people, each click becomes one 64-bit number, with its time in the high half and its campaign in the low half, so sorting the numbers puts clicks in time order. A single pass then finds each session's 7-day window. Rebuilding these per-person stages was the final commit, from 0.718 s to 0.665 s.

### memory and exit

Large blocks of memory come straight from the operating system, aligned for <span class="gloss-term" data-gloss="Memory pages of 2 MB instead of the usual 4 KB. Fewer, larger pages mean fewer page faults and fewer misses in the CPU's address-translation cache.">huge pages</span>. I didn't know whether the scorer allowed them, so I measured both ways: 0.665 s with them, 0.716 s without. Output columns are reserved at their expected size up front, because growing them by doubling makes the system find, zero and copy memory again at every step.

The output is Parquet, a column-based table format, written by a small writer of my own with no dependencies. On a 7-million-row test table it used 850 million instructions and 2 MB of memory, against 2,334 million and 443 MB for the standard Rust libraries. Each thread writes its own part of the shopper table as soon as it finishes.

Exit was the last thing I tuned. Handing gigabytes of memory back to the operating system is single-threaded work if left to the end. So once the last phase no longer needs them, all eight threads release their share in parallel, and the program exits without further cleanup. That took the run from 0.859 s to 0.835 s.

## what it adds up to

To see where the speed came from, I rebuilt the final version on my laptop, an M2 Max, where it ran the 20-million-event set in about 0.7 s. The fast parser is Intel-only, so there every line takes the careful path and this understates the real engine. The exact fallback took 16.9 s on the same data. It ran 60.1 billion instructions to the fast engine's 41.7 billion: only 1.4 times the work, for a far longer run. Most of the speed came from how the work touches memory and splits across threads, more than from doing less of it.

The biggest steps all changed where work happens. Records go straight to the partition that will use them, so threads share nothing while parsing, and most of the sorting turned into bins and integer keys. Each fast path has an exact one behind it, so no shortcut depended on the data being polite.
