import { useState } from "react";
import { Alert, Button, Form, Input, Modal, Radio, Tooltip } from "antd";
import toast from "react-hot-toast";
import pyservices from "../../../pyservices/client";
import { errorText } from "../format";

/** The rules of POST /accounts/admins (B105), checked here first so most mistakes never reach the server. */
const PASSWORD_MIN = 12;
const PASSWORD_MAX_BYTES = 72;
const GENERATED_LENGTH = 20;
/** No look-alikes (0/O, 1/l/I), so a password read out or retyped comes through intact. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";

/** A random password from the browser's crypto source (rejection sampling, so every character is equally likely). */
const generatePassword = (): string => {
  const limit = 256 - (256 % ALPHABET.length);
  const out: string[] = [];
  while (out.length < GENERATED_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(GENERATED_LENGTH * 2))) {
      if (byte < limit && out.length < GENERATED_LENGTH) out.push(ALPHABET[byte % ALPHABET.length]);
    }
  }
  return out.join("");
};

const passwordProblem = (value: string): string | null => {
  if (!value) return "Enter a password or press Generate.";
  if (value !== value.trim()) return "The password must not start or end with a space.";
  if (value.length < PASSWORD_MIN) return `The password must be at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES) return "The password is too long.";
  return null;
};

interface Values {
  firstName: string;
  lastName: string;
  email: string;
  role: "admin" | "superadmin";
  password: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

/**
 * Add admin (B105, AUTH_SOURCE=local only): the superadmin sets the first password here and hands it over; the
 * server never sends a password back, so this is the only place it is seen. A new superadmin still waits for
 * confirmation on the Superadmins card.
 */
const AddAdminModal = ({ open, onClose, onCreated }: Props) => {
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const role = Form.useWatch("role", form);

  const close = () => {
    setError(null);
    onClose();
  };

  const generate = () => {
    form.setFieldValue("password", generatePassword());
    form.validateFields(["password"]);
  };

  const copy = async () => {
    const password: string = form.getFieldValue("password") ?? "";
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      toast.success("Password copied.");
    } catch {
      toast.error("Couldn't copy. Select the password and copy it yourself.");
    }
  };

  const save = async () => {
    let values: Values;
    try {
      values = await form.validateFields();
    } catch {
      return; // the form shows what is wrong
    }
    setSaving(true);
    setError(null);
    try {
      const { data } = await pyservices.post<{ name: string; role: string }>("/accounts/admins", values);
      toast.success(
        data.role === "superadmin"
          ? `Account created for ${data.name}. Confirm them on the Superadmins card, then give them their password.`
          : `Account created for ${data.name}. Give them their password; it isn't shown again.`,
        { duration: 6000 }
      );
      onCreated();
      close();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Add admin"
      okText="Create account"
      confirmLoading={saving}
      onOk={save}
      onCancel={close}
      destroyOnHidden
      afterOpenChange={(visible) => visible && form.resetFields()}
    >
      <Form<Values> form={form} layout="vertical" requiredMark={false} initialValues={{ role: "admin" }} preserve={false}>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Form.Item
            name="firstName"
            label="First name"
            rules={[{ required: true, whitespace: true, message: "Enter the first name." }, { max: 255 }]}
          >
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item
            name="lastName"
            label="Last name"
            rules={[{ required: true, whitespace: true, message: "Enter the last name." }, { max: 255 }]}
          >
            <Input autoComplete="off" />
          </Form.Item>
        </div>
        <Form.Item
          name="email"
          label="Email"
          extra="They sign in with this address."
          rules={[
            { required: true, message: "Enter the email address." },
            { type: "email", message: "This is not a valid email address." },
            { max: 254 },
          ]}
        >
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item name="role" label="Role">
          <Radio.Group
            options={[
              { value: "admin", label: "Admin" },
              { value: "superadmin", label: "Superadmin" },
            ]}
          />
        </Form.Item>
        {role === "superadmin" && (
          <Alert
            className="!mb-4"
            type="info"
            showIcon
            message="A new superadmin gets in as an admin until one of you confirms them on the Superadmins card."
          />
        )}
        <Form.Item
          label="First password"
          required
          extra={`At least ${PASSWORD_MIN} characters. Copy it and give it to them yourself; it isn't shown again.`}
        >
          <div className="flex gap-2">
            <Form.Item
              name="password"
              noStyle
              rules={[
                {
                  validator: (_, value: string | undefined) => {
                    const problem = passwordProblem(value ?? "");
                    return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
                  },
                },
              ]}
            >
              <Input.Password autoComplete="new-password" className="flex-1" />
            </Form.Item>
            <Button onClick={generate}>Generate</Button>
            <Tooltip title="Copy the password">
              <Button onClick={copy}>Copy</Button>
            </Tooltip>
          </div>
        </Form.Item>
      </Form>
      {error && <Alert type="error" showIcon message={error} />}
    </Modal>
  );
};

export default AddAdminModal;
