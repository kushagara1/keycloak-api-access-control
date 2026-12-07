# Why a Keycloak login succeeded while the finance API rejected the request

**Kushagra Saxena · Deakin University · SIT736 Identity and Access Management, Week 7**

I tested access to a finance report from a single-page application backed by Keycloak. An HR manager could initially read the same report as a Finance manager because the API checked a general manager role. Later, after I enabled audience validation, even the eligible Finance user received a denial. The two outcomes pointed to different questions: who may read the report, and which API may accept the token?

## How I narrowed access to the report

The initial role check worked as configured. Both test users had the manager role, so both could retrieve the report. That result exposed the problem with the rule itself: it gave the HR manager access to Finance data. I tested a more specific policy that required the `manager-fin` role, the Finance department, high clearance and a request during business hours. Keycloak administrators controlled the department attribute used in that decision.

| Lab check | Observed result | Evidence in my Week 7 report |
| --- | --- | --- |
| Finance manager and HR manager both held the original manager role | Both could read the finance report | Figures 10-11 |
| Finance manager met the role, department, clearance and time conditions | Report returned | Figure 49 |
| HR manager had high clearance, or a Finance user had low clearance | Each was denied under the revised policy | Figures 50-54 |

## Why the eligible user was denied

The API expected `protected-api` in the access token’s audience claim (`aud`). The first token did not contain that audience. Keycloak had authenticated the user for the web application, but the token did not identify the finance API as an intended recipient. The API rejected it. I kept the audience check enabled and corrected the token configuration.

| Evidence | What it showed |
| --- | --- |
| Figure 55 | The request failed audience validation. |
| Figure 56 | The backend expected the audience `protected-api`. |
| Figures 57-58 | I registered the API as a Keycloak client and added an audience mapper for the web client, `week7app`. |
| Figure 59 | A newly issued access token included `protected-api`, and the eligible user could retrieve the finance report. |

The useful comparison was between two requests from an eligible user. The failed request and the successful retest differed in the token’s audience. Granting the user more roles would have addressed the wrong check. I could explain the configuration change and verify that it fixed the original failure.

## Run the companion example

The accompanying `api-abac.js` is a newly written portfolio reconstruction based on my report. The figures above refer to the university lab. The example uses synthetic report data and defines business hours as 09:00 inclusive to 17:00 exclusive in Melbourne.

With Node.js 22.12 or newer, run the eight authorisation checks locally. This command needs no packages or Keycloak instance:

```sh
node api-abac.js --test-policy
```

To start the example HTTP endpoint against your own Keycloak realm, run these commands in a new directory containing the JavaScript file. Replace the example issuer with your realm’s exact issuer:

```sh
npm init -y
npm install express@5 jose@6
export KEYCLOAK_ISSUER='http://localhost:8080/realms/example'
node api-abac.js
```

Send a GET request to `http://127.0.0.1:3000/finance-report` with a fresh Keycloak bearer access token. The example expects an RS256 signature, the configured issuer, the audience `protected-api`, an expiry and a subject. Missing or invalid credentials receive HTTP 401. A valid token whose holder fails the finance policy receives HTTP 403. An eligible request receives HTTP 200 and synthetic report data.

**Verification scope.** The eight local checks cover the role, department, clearance and time rules in the reconstructed code. The audience failure and successful retest above are observations from the original lab. The reconstructed HTTP endpoint has not been verified against that original Keycloak realm.

