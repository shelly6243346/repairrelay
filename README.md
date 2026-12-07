# RepairRelay

RepairRelay is an AI maintenance desk for small landlords and independent property managers. It triages tenant repair requests, suggests a vendor from the landlord's own list, and keeps the tenant and the owner updated. A person approves every outbound message and every dispatch.

The pages in this repository are a working demo. Sample tenants, vendors, and invoices are fictional. Nothing is emailed or texted.

![RepairRelay desk with a fictional emergency request and the triage panel](docs/screenshot.png)

## Pain point

Maintenance for a small portfolio still lives in a personal phone. A gas smell and a slow drain arrive in the same thread. The vendor who will actually show up lives in someone's memory. The invoice lands in a different tool from the property note. One request becomes a message, a unit record, and a bill that never meet.

The person covering 20 or 200 units is the dispatcher, the bookkeeper, and the one the tenant is waiting on. Tools built for large operators assume a staffed desk and a stack of systems. The small desk does not have that.

## Target users

RepairRelay is for the underserved middle of US rental operations:

- Small landlords with roughly 5 to 500 units
- Independent property managers of similar portfolios
- Owner-operators who still want their name on every tenant update and every truck roll

It is a single desk for that person, not a platform rollout for an institutional operator. The sample company in the app, Rivera Residential, is fictional and stands in for that user.

## Why it's fundable now

Investors are already funding AI for property operations and maintenance. The products below sit next to RepairRelay's problem, and they are aimed at larger software stacks or broader operating systems. The small US landlord and the independent manager are still running the same request across a text thread, a vendor contact, and a spreadsheet.

- [Lette](https://www.lette.ai/blog/we%E2%80%99ve-raised-6.5m-seed-round) raised a $6.5M seed led by Peak (October 26, 2026). Lette says it supports 30,000+ homes and that over 60% of resident support and maintenance requests are handled automatically.
- [Vessla](https://seedcamp.com/views/vessla-raises-3-3m-to-build-the-agentic-operating-system-for-real-estate/) raised a $3.3M pre-seed led by Seedcamp (October 19, 2026) for an agentic operating system for real estate. Seedcamp notes that a single maintenance request can involve an email, a property record, a contract, and an invoice handled in different tools.
- [PropServ](https://jensonventures.com/jenson-ventures-leads-seed-investment-in-propserv-to-modernise-property-maintenance/) raised a seed led by Jenson Ventures (March 2026) for AI-powered property maintenance triage and contractor dispatch. Jenson Ventures says 500+ property businesses use it.
- [Y Combinator Fall 2026](https://ycbatchwatch.com/directory?batch=Fall+2026&category=Vertical+AI+Agents+%2F+Industry+Co-pilots) includes many vertical AI agent companies for property and operations, for example Ascenix and Fleety.

RepairRelay takes the same job — read the request, name the urgency, pick a trade, dispatch, and keep the record — and aims it at the 5 to 500 unit desk, with a human approving every message.

## How to run

No install, no build, and no API key.

- Open `index.html` in a browser. That works from the file on disk (`file://`) and from GitHub Pages served from the `main` branch root.
- The desk is `app/index.html` (on GitHub Pages, `/app/` or `/app/index.html`).
- The home page has a waitlist form. It checks the fields and stores entries in this browser's local storage. It does not send email.
- The desk ships with a fictional portfolio. A banner on the desk says so. Use **Reset sample data** in the sidebar to restore that portfolio.
- Approving a draft marks it sent inside the browser only.

Pricing on the home page ($49, $149, and $399 a month) is hypothetical and labeled as an example. It is not an offer.

## Next steps

- Connect a real text and email inbox, and keep the same approval step before anything is delivered.
- Let the landlord bring the vendor list they already use, including coverage and rates.
- Attach the cost lines to the bookkeeping export they already file.
- Add a second seat for an assistant, with the owner still required on dispatch.
- Keep triage explainable when a model is added later: show the evidence, and leave the send button with a person.
