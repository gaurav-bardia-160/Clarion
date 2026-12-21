**Historical reference.** The 16.0 release uses [current evidence](HYBRID-EVIDENCE.md) and [current measurements](PERFORMANCE.md). Provider eligibility and terms were not re-evaluated for live use.

# Clareon Hybrid • Free inference review

14 December 2026 • Documentation only • ₹0 budget • No live provider approved

The competition path runs offline. No service account, billing setup, API credential, live test or transfer of records was used. Published quotas can change and do not establish entitlement for a particular school or region.

## GroqCloud • GPT-OSS-20B

- Potential use in an eligible environment is reasoning about a constrained review question. Groq lists the model for [strict schema output](https://console.groq.com/docs/structured-outputs). Its [free-plan limits](https://console.groq.com/docs/rate-limits) list 30 requests per minute, 1,000 requests per day, 8,000 tokens per minute and 200,000 tokens per day. Limits apply at organisation level. Additional input or output caps can apply.
- The [services agreement](https://console.groq.com/docs/legal/services-agreement) requires users to be at least 18. It provides for customer applications subject to its conditions, the acceptable-use rules and model terms. No student access or shared credentials. This is excluded from the student prototype.
- Standard inference content is generally transient. Reliability or abuse investigation can involve retention for up to 30 days or longer under legal requirements. Usage metadata remains. Training requires express permission or instruction. Review [data controls](https://console.groq.com/docs/your-data) and the [services agreement](https://console.groq.com/docs/legal/services-agreement).
- [Upgrading requires payment details](https://console.groq.com/docs/billing-faqs). Keep paid services out of scope. The [trust FAQ](https://trust.groq.com/faq) does not establish an Indian data-residency guarantee. Indian account availability for the intended school was not confirmed. Do not assume uninterrupted free capacity.

## Cloudflare Workers AI • Llama 3.3 70B Instruct FP8 Fast

- A [24,000-token instruction model](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) could support review suggestions. [JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) can fail and still needs local validation.
- [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) lists 10,000 Neurons per day on Free. The listed model consumes 26,668 per million input tokens and 204,805 per million output tokens. There is no fixed tokens-per-day equivalent independent of the mix. [Text generation limits](https://developers.cloudflare.com/workers-ai/platform/limits/) list a general ceiling of 300 requests per minute with model exceptions. Paid plans can bill overages.
- The [data policy](https://developers.cloudflare.com/workers-ai/platform/data-usage/) describes no training on customer content and transient processing for ordinary stateless inference with exceptions. Stateful features, third parties and operational metadata have different rules.
- The [self-serve agreement](https://www.cloudflare.com/terms/) requires authority to bind the organisation and allows withdrawal of free offerings. Verify model-specific commercial rights. A numeric minimum age and specific India eligibility for this use were not established in the reviewed official sources. Unresolved eligibility excludes use here. Indian residency and a free service guarantee are unverified.

## Google Gemini API • unpaid text inference

- [Structured output](https://ai.google.dev/gemini-api/docs/structured-output) supports a JSON Schema subset. [India is listed](https://ai.google.dev/gemini-api/docs/available-regions). [Free availability](https://ai.google.dev/gemini-api/docs/pricing) depends on model and feature. [Request and token quotas](https://ai.google.dev/gemini-api/docs/rate-limits) depend on project, model and tier. No specific numeric allowance was confirmed for this project. Paid billing would introduce financial exposure.
- [API terms](https://ai.google.dev/gemini-api/terms) require age 18 and exclude API clients directed at or likely to be accessed by minors. This rules out this competition application even if an adult has an account. The service is aimed at professional and business development. Unpaid inputs and outputs can support product and machine-learning improvement, with possible human review. No general zero-retention guarantee was established. Exclude company material.

## Decision and remaining authorisation

No provider satisfies all eligibility, disclosure and cost checks for this prototype. Any independent school review must cover the intended users as well as the operator. Adult credentials cannot resolve an end-user restriction. See [the release gates](CLOUD-TRANSPORT.md). Keep the student demonstration offline.
