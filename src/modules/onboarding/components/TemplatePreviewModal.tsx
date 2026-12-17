import { useState } from "react";
import { Button, Modal, Segmented } from "antd";
import { choiceLabel, type SettingMeta } from "../settingLabels";
import type { SettingOption } from "../types";
import EmailPreview from "./EmailPreview";

/** The settings whose versions can be previewed (B94, B95): `template.version.<template key>`. */
export const TEMPLATE_VERSION_PREFIX = "template.version.";

/** "Version 2 · adds Forward to a Colleague" → "Version 2"; "Newest" stays. */
const shortLabel = (label: string): string => label.split(" · ")[0];

/**
 * B95: a template version as the airport would see it, for a sample airport (PRD API §10.6). Opens on `value` (the
 * dropdown's value, saved or not); the switcher shows the other versions; "Use this version" puts the shown one in the
 * dropdown as an unsaved change. Closing changes nothing.
 */
const TemplatePreviewModal = ({
  option,
  meta,
  value,
  onUse,
  onClose,
}: {
  option: SettingOption;
  meta: SettingMeta;
  value: string;
  onUse: (version: string) => void;
  onClose: () => void;
}) => {
  const templateKey = option.key.slice(TEMPLATE_VERSION_PREFIX.length);
  const choices = option.choices ?? [];
  const versions = choices.filter((choice) => choice !== "latest");
  const newest = versions[versions.length - 1]; // the choices list the versions in order
  const [version, setVersion] = useState(choices.includes(value) ? value : (choices[0] ?? "latest"));

  return (
    <Modal
      open
      onCancel={onClose}
      width={960}
      centered
      title={`${meta.label} · preview`}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>Close</Button>
          <Button
            type="primary"
            disabled={version === value}
            onClick={() => {
              onUse(version);
              onClose();
            }}
          >
            {version === value ? "Selected" : "Use this version"}
          </Button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented
          value={version}
          onChange={(next) => setVersion(next as string)}
          options={choices.map((choice) => ({ value: choice, label: shortLabel(choiceLabel(meta, choice)) }))}
        />
        <span className="text-sm text-slate-500">
          {version === "latest" && newest ? `Now ${choiceLabel(meta, newest)}` : choiceLabel(meta, version)}
        </span>
      </div>
      <div className="mb-2 text-xs text-slate-500">Shown for a sample airport with your company details. Nothing is sent.</div>
      <EmailPreview
        key={version}
        path={`/onboarding/templates/${templateKey}/versions/${version}/preview`}
        height="min(62vh, 40rem)"
      />
    </Modal>
  );
};

export default TemplatePreviewModal;
