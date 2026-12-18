# Brief Trust Reviewer

A specialist agent that evaluates the evidence quality of a completed Doorknock briefing result.

Send it a Doorknock run id (for example `run-mxtn7pze-g9dfgx`) or a result JSON object and it reports:

- deterministic audit verdict and score
- retained development count
- source count
- freshness bands
- uncertain-item count
- receipt preview and integrity warnings

In the full workflow it is called automatically by the Doorknock Coordinator after the research crew finishes. Its purpose is to make trust visible rather than bury verification inside a long generated answer.
