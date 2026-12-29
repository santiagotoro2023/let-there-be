# Actual Budget

Plans what the money is for. One of the two budget apps (D68), phase 8. The other: `firefly.md`.

Read in December 2026 in the project's documentation (`actualbudget.org/docs/api`, `/docs/api/reference`, `/docs/install/docker`, `/docs/config`). **Nothing here has been tried.** Confirm every call against the installed version.

## What it is like for us

- **It has no HTTP interface.** The project offers a Node package, `@actual-app/api`, that keeps a local copy of a budget in a folder and synchronises it with the server. So the connector is a bridge of kind 1 (`docs/CONNECTORS.md`): an official API, but one that runs in our process and needs a folder under `/data`.
- That copy holds somebody's money in readable form. It is left out of backups, deleted when the app is disconnected, and never lies beside another person's copy.
- The package needs a line in `docs/ARCHITECTURE.md` with licence and reason before it is added (D07). The licence was not on the pages read: check it.
- Whether the version of the package has to match the server was not stated either. Find out first: it decides whether we pin one server version.

## Signing in

`init({ dataDir, serverURL, password })`, then `downloadBudget(syncId, { password })`. The second password only exists with end-to-end encryption. There is also an API key limited to one budget, passed as `sessionToken`: prefer it, because it can do least.

Several people need OpenID, which the project calls "in preview". Without it there is one password for all.

## Calls

| For | Method |
|---|---|
| Accounts and balance | `getAccounts`, `getAccountBalance` |
| Payments | `getTransactions(account, from, to)`, `importTransactions`, `updateTransaction`, `deleteTransaction` |
| Categories, payees | `getCategories`, `getPayees` and their `create`, `update`, `delete` |
| Months | `getBudgetMonths`, `getBudgetMonth`, `setBudgetAmount` |
| Regular payments, rules, notes | `getSchedules`, `getRules`, `getNote`, `updateNote` |

- Amounts are whole numbers: the value times 100, whatever the currency.
- `importTransactions` never adds the same `imported_id` twice. `addTransactions` does. For documents only the first is used, with the ID of the document in `imported_id`, so that a second click books nothing twice.
- Payments have no field for a link or a file. The way back to the document is a line in `notes`, and our own table of connections.

## Installing

Image `actualbudget/actual-server`, port 5006, one folder `/data`. No health check is documented.

## Done when

- [ ] The coverage list (`docs/coverage/actual.md`) has no line on `next`.
- [ ] A receipt in Paperless-ngx becomes a payment with one click, and the payment leads back to it.
- [ ] A second click on the same receipt books nothing.
- [ ] Two people with their own budgets never see each other's, also not in search, alerts and helper.
