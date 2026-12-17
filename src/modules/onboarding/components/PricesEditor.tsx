import { useState } from "react";
import { Button, Input, InputNumber, Table } from "antd";

type Price = { input: number; output: number; cachedInput?: number | null };
export type Prices = Record<string, Price>;

type Row = { model: string } & Price;

const COLUMNS: { key: keyof Price; title: string }[] = [
  { key: "input", title: "Input" },
  { key: "output", title: "Output" },
  { key: "cachedInput", title: "Cached input" },
];

/** The `ai.prices` setting as a table: one row per model, USD per 1 million tokens; models can be added and removed. */
const PricesEditor = ({
  value,
  disabled,
  onChange,
}: {
  value: Prices;
  disabled: boolean;
  onChange: (next: Prices) => void;
}) => {
  const [newModel, setNewModel] = useState("");
  const name = newModel.trim();
  const rows: Row[] = Object.entries(value).map(([model, price]) => ({ model, ...price }));

  const setPrice = (model: string, key: keyof Price, next: number | null) =>
    onChange({ ...value, [model]: { ...value[model], [key]: next ?? (key === "cachedInput" ? null : 0) } });

  const remove = (model: string) => {
    const next = { ...value };
    delete next[model];
    onChange(next);
  };

  const add = () => {
    if (!name || value[name]) return;
    onChange({ ...value, [name]: { input: 0, output: 0, cachedInput: null } });
    setNewModel("");
  };

  return (
    <div className="w-full max-w-3xl">
      <Table<Row>
        size="small"
        rowKey="model"
        pagination={false}
        dataSource={rows}
        locale={{ emptyText: "No models yet." }}
        columns={[
          { title: "Model", dataIndex: "model", render: (model: string) => <span className="font-medium">{model}</span> },
          ...COLUMNS.map((column) => ({
            title: column.title,
            key: column.key,
            width: 110,
            render: (_: unknown, row: Row) => (
              <InputNumber
                size="small"
                min={0}
                step={0.01}
                className="!w-full"
                prefix="$"
                value={row[column.key] ?? null}
                disabled={disabled}
                onChange={(next) => setPrice(row.model, column.key, next)}
              />
            ),
          })),
          {
            title: "",
            key: "remove",
            width: 70,
            render: (_: unknown, row: Row) => (
              <Button size="small" type="link" danger disabled={disabled} onClick={() => remove(row.model)}>
                Remove
              </Button>
            ),
          },
        ]}
      />
      <div className="mt-2 flex gap-2">
        <Input
          size="small"
          placeholder="Model name"
          value={newModel}
          disabled={disabled}
          onChange={(event) => setNewModel(event.target.value)}
          onPressEnter={add}
          style={{ width: 220 }}
        />
        <Button size="small" disabled={disabled || !name || Boolean(value[name])} onClick={add}>
          Add model
        </Button>
      </div>
    </div>
  );
};

export default PricesEditor;
