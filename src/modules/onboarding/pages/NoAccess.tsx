import { Link } from "react-router-dom";
import { Result } from "antd";

/** Shown when the user lacks `view` or PyServices answers 403 (PRD API §26 guard). */
const NoAccess = () => (
  <Result
    status="403"
    title="No access to Onboarding"
    subTitle="Your account does not have access to the onboarding module. Ask a superadmin if you need it."
    extra={<Link to="/dashboard">Back to SimplyFly</Link>}
  />
);

export default NoAccess;
