import { BackOffice } from "convex-back-office/react";
import "convex-back-office/styles.css";
import { api } from "../convex/_generated/api.js";
import { PEOPLE, pickPerson, usePerson, type DemoPerson } from "./demoAuth.js";

const BASE_PATH = "/backoffice";

function App() {
  const { pathname } = window.location;
  const isBackOffice =
    pathname === BASE_PATH || pathname.startsWith(`${BASE_PATH}/`);
  return (
    <>
      <DemoBar />
      <main>
        {isBackOffice ? (
          <BackOffice
            api={api.backOffice}
            basePath={BASE_PATH}
            signIn={<p>In this demo, pick a person in the bar at the top.</p>}
            signOut={<button onClick={() => pickPerson(null)}>Sign out</button>}
          />
        ) : (
          <div className="home">
            <h1>Back Office example</h1>
            <p>
              This stands in for your own app. The Back Office is installed at{" "}
              <a href={BASE_PATH}>{BASE_PATH}</a>.
            </p>
          </div>
        )}
      </main>
    </>
  );
}

/** Not part of Back Office. See demoAuth.ts. */
function DemoBar() {
  const person = usePerson();
  return (
    <div className="demo-bar">
      <strong>Demo only: pretend sign-in, no password</strong>
      <label>
        Signed in as{" "}
        <select
          value={person ?? ""}
          onChange={(event) =>
            pickPerson((event.target.value || null) as DemoPerson | null)
          }
        >
          <option value="">Nobody</option>
          {Object.entries(PEOPLE).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export default App;
