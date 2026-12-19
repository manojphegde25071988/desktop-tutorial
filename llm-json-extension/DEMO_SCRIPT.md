# Demo script (about 90 seconds)

1. **0:00–0:10** Show the popup. Name the two providers: Gemini Flash and Claude Haiku.
2. **0:10–0:25** Pick Gemini, paste the first task sentence from `eval/tasks.json`, press Run. Point to the live output appearing as it streams.
3. **0:25–0:45** Show the validated result panel: the JSON matches the schema, and the metrics line shows attempts, latency and tokens.
4. **0:45–1:10** Paste an input that triggers a bad reply (e.g. the outage case). Show the retry: the status changes, the retry separator appears, and the error text is in the retry prompt.
5. **1:10–1:25** Switch to Claude Haiku, run the same input, and point out the latency and token numbers.
6. **1:25–1:30** Show `eval/RESULTS.md` with the filled-in table.
