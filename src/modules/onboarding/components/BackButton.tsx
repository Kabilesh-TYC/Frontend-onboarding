import { useNavigate } from "react-router-dom";
import { Button } from "antd";

/**
 * The way back from a detail page to its list ("Back to all emails"). `inline`: a button for the page's title row, at
 * the right end of its actions; otherwise a small button at the right on its own line (while the title is not there).
 */
const BackButton = ({ to, label, inline = false }: { to: string; label: string; inline?: boolean }) => {
  const navigate = useNavigate();
  const button = (
    <Button size={inline ? "middle" : "small"} onClick={() => navigate(to)}>
      Back to {label}
    </Button>
  );
  return inline ? button : <div className="mb-2 flex justify-end">{button}</div>;
};

export default BackButton;
