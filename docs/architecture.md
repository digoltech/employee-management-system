# How a request moves through Employee Management System

The Vite React client in frontend/src calls the Express API in backend/src. Routes run authentication, role and input checks before controllers access MongoDB. Attendance photos belong in private storage outside the checkout. Corrections require replica-set transactions. Test date boundaries and rejected role changes.

## Trace your first change

Start with a visible user action. Find its handler, follow the call to the server, and record the input schema, allowed role, record filter and persistence operation. Locate a nearby test. Check both the successful response and what an unauthorized user sees.

Use project-documentation/ for product context. Treat the running code and its tests as the source for current contracts. Clarify discrepancies with the mentor before expanding scope.

Document any changed API with request, response, error status, sample synthetic data and compatibility notes. For a database change include migration order, backup assumptions and rollback strategy.
