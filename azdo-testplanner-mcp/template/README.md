# Test Plan Template

Place your `TestPlanTemplate.xlsx` file in this folder.

## Expected structure

The workbook must contain a sheet named **`Test Cases`** with the following layout:

| Cell | Content |
|------|---------|
| C5 | Server / Environment |
| C7 | Sprint |
| F7 | Escalation Number |
| C9 | Test Plan Title |
| C11 | Tester Name |
| Rows 14–62 | Test case data (see column map below) |

### Column map (Test Cases sheet)

| Col | # | Field |
|-----|---|-------|
| B | 2 | Test No |
| C | 3 | Feature ID |
| D | 4 | PBI ID |
| E | 5 | Process Area |
| F | 6 | Peer Review? |
| G | 7 | Peer Review Status |
| H | 8 | AI Generated |
| I | 9 | Automation |
| M | 13 | Testing Method |
| N | 14 | Executive Process |
| O | 15 | Test Path |
| P | 16 | Pre-Conditions |
| Q | 17 | Scenario |
| R | 18 | Step ID |
| S | 19 | Step Name |
| T | 20 | Expected Result |
| U | 21 | Acceptance Criteria |
| V | 22 | Browser / OS |
| W | 23 | Application |
| X | 24 | Permissions |
| Y | 25 | Pre/Post Deployment |
| Z | 26 | Resolution |
| AA | 27 | Test Type |
| AB | 28 | Test Data |
| AC | 29 | Run Status |
| AG | 33 | Planned Sprint |
| AH | 34 | Applicable Regions |
| AI | 35 | Additional Notes |

You can adapt `generate-excel.ts` to match a different column layout by updating the `COL` mapping.
