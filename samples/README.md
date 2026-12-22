# Sample CSV files

Made-up employees for trying the **Import CSV** button on the Employees page. Nobody
here is a real person. The files were written by `backend/scripts/generate-samples.js`
(`cd backend && npm run samples`), which uses a fixed random seed, so they come out
the same every time.

They fit the demo company from `npm run seed:demo`: the same six departments, managers
who exist there, and no email that's already taken.

| File | What happens when you import it |
|---|---|
| `employees-sample.csv` | 50 people, all valid. The preview says "50 people ready to import". |
| `employees-with-errors.csv` | 12 rows: 10 with errors and 1 with a warning. Nothing can be imported until they are fixed. |

## The mistakes in `employees-with-errors.csv`

| Line | Mistake | What EMS says |
|---|---|---|
| 2 | none | Ready |
| 3 | email left empty | email is missing |
| 4 | `anil.kumar@` | doesn't look like an email address |
| 5 | department `Enginering` | doesn't exist, and lists the real departments |
| 6 | joins on 2030-01-15 | is in the future: use Recruitment → Hire for future joiners |
| 7 | `31/02/2024` | isn't a date |
| 8 | same email as line 2 | is also used on line 2 |
| 9 | employment type `Freelance` | should be Full-time, Part-time, Contract or Intern |
| 10 | phone `call reception` | should contain only digits, spaces, + - ( ) |
| 11 | `neha.kapoor@acme-demo.in` | already belongs to Neha Kapoor in EMS |
| 12 | manager `Someone Who Left` | **warning only**: not an employee in EMS or in this file |
| 13 | name and role left empty | name is missing, role is missing |

Line numbers count the heading row as line 1, as a spreadsheet or text editor does.
`backend/test/employeeImport.test.js` checks that both files still behave as described here.

## Making your own file

On the Employees page, choose **Import CSV**, then **Download template**. Or choose
**Download CSV** to export the people you see, edit the file, and import it into another
EMS.

| Column | Required | Notes |
|---|---|---|
| `name` | yes | |
| `email` | yes | must not already be in EMS |
| `role` | yes | the job title |
| `department` | yes | must already exist (upper or lower case doesn't matter) |
| `joiningDate` | yes | `2024-03-15` or `15/03/2024` (day first); today or earlier |
| `phone` | no | |
| `employmentType` | no | Full-time (default), Part-time, Contract or Intern |
| `manager` | no | a name or employee ID; an unknown one is only a warning |

Other columns (for example an employee ID or status) are ignored: EMS gives everyone
a new ID and marks them Active. One file can hold up to 500 people.
