import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Segmented, Spin } from "antd";
import { errorText, tidyText } from "../format";
import { getRaw } from "../raw";

/**
 * PRD API §10.3 PREVIEW_CSP without `sandbox` (a meta tag cannot set it; the iframe's own `sandbox` covers it), and a
 * base target: with `sandbox=""` a new window is blocked, so a click on a link leaves the frame where it is instead of
 * opening the site inside it.
 */
const HEAD_GUARD =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline'">` +
  `<base target="_blank">`;

/** The guard first in <head>, after the doctype (text before the doctype would switch the page to quirks mode). */
const guarded = (html: string): string => {
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + HEAD_GUARD + html.slice(head.index + head[0].length);
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  if (doctype) return doctype[0] + `<head>${HEAD_GUARD}</head>` + html.slice(doctype[0].length);
  return `<head>${HEAD_GUARD}</head>${html}`;
};

type View = "html" | "text";

/**
 * What the airport sees (B72): the §10.3 preview of one of our emails as rendered HTML in a sandboxed iframe (no
 * scripts, forms, popups or navigation; the form URL and reply address are ••••), or as its plain text. Each view is
 * read when first shown; "Load again" reads the shown one again. Give it `key={emailId}` so another email starts afresh.
 * `path` reads another preview of the same kind instead, e.g. a template version (B95).
 */
const EmailPreview = ({ emailId, path, height = "36rem" }: { emailId?: string; path?: string; height?: string }) => {
  const source = path ?? `/onboarding/emails/${emailId}/preview`;
  const [view, setView] = useState<View>("html");
  const [bodies, setBodies] = useState<Partial<Record<View, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [reads, setReads] = useState(0); // remounts the iframe: a srcdoc set on a mounted, empty frame may stay blank

  const read = useCallback(
    async (which: View) => {
      setLoading(true);
      setError(null);
      try {
        const response = await getRaw<string>(source, "text", { format: which });
        setBodies((current) => ({ ...current, [which]: which === "html" ? guarded(response.data) : tidyText(response.data) }));
        setReads((count) => count + 1);
      } catch (err) {
        setError(errorText(err));
      } finally {
        setLoading(false);
      }
    },
    [source],
  );

  const body = bodies[view];
  useEffect(() => {
    if (body === undefined) read(view);
  }, [body, view, read]);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Segmented
          size="small"
          value={view}
          onChange={(value) => setView(value as View)}
          options={[
            { value: "html", label: "Email" },
            { value: "text", label: "Text" },
          ]}
        />
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">The form link and the reply address are hidden as ••••.</span>
          <Button size="small" onClick={() => read(view)} loading={loading && body !== undefined}>
            Load again
          </Button>
        </div>
      </div>
      {error && <Alert type="warning" showIcon message="The preview could not be shown." description={error} className="!mb-2" />}
      <Spin spinning={loading && body === undefined}>
        {view === "html" ? (
          body === undefined ? (
            <div className="rounded-lg border border-slate-200 bg-white" style={{ height }} />
          ) : (
            <iframe
              key={reads}
              title="Email preview"
              sandbox=""
              srcDoc={body}
              className="block w-full rounded-lg border border-slate-200 bg-white"
              style={{ height }}
            />
          )
        ) : (
          <pre
            className="overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-3 font-sans text-sm"
            style={{ maxHeight: height, minHeight: "6rem" }}
          >
            {body}
          </pre>
        )}
      </Spin>
    </div>
  );
};

export default EmailPreview;
