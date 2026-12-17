import { Tooltip } from "antd";
import { questionTitle } from "../meta";
import type { MetaQuestion } from "../types";

/** A question's short name (or `title`), its full wording from the email in a tooltip. */
const QuestionTitle = ({ question, title }: { question: MetaQuestion; title?: string }) => (
  <Tooltip
    title={question.label}
    placement="topLeft"
    arrow={false}
    mouseEnterDelay={0.25}
    color="#fff"
    styles={{ root: { maxWidth: 360 }, body: { color: "#334155", fontSize: 13, lineHeight: 1.5, padding: "8px 12px" } }}
  >
    <span className="cursor-help">{title ?? questionTitle(question)}</span>
  </Tooltip>
);

export default QuestionTitle;
