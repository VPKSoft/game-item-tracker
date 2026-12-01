import { Alert, Form, Modal, Select, Tooltip } from "antd";
import * as React from "react";
import { useTranslation } from "react-i18next";
import {
    type AmountImportFile,
    type AmountImportMapping,
    type AmountImportResult,
    defaultNameField,
    getImportTargets,
    importAmounts,
    suggestMapping,
    toCamelCase,
} from "../Domain/AmountImport.ts";
import type { Save } from "../Schemas/SaveSchema.ts";
import type { Template } from "../Schemas/TemplateSchema.ts";

type Props = {
    template: Template;
    save: Save;
    /** The file to import; the dialog is open while it is set. */
    file?: AmountImportFile;
    fileName?: string;
    onCancel: () => void;
    /** Called with the result computed from the current save. */
    onApply: (result: AmountImportResult) => void;
};

/** How many names that match no item the dialog lists. */
const maxListedNames = 50;

/** Field names in the first column, their counter boxes in the second. */
const fieldGrid: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: "minmax(80px, max-content) 1fr",
    alignItems: "center",
    gap: 8,
};

type ContentProps = Omit<Props, "file"> & { file: AmountImportFile };

/** The dialog body; mounted per file, so the field choices start from the file's suggestions. */
const ImportAmountsContent = ({ template, save, file, fileName, onCancel, onApply }: ContentProps) => {
    const { t } = useTranslation();
    const targets = React.useMemo(() => getImportTargets(template), [template]);
    const [nameField, setNameField] = React.useState(() => defaultNameField(file) ?? "");
    const [mapping, setMapping] = React.useState<AmountImportMapping>(() =>
        suggestMapping(template, file.numberFields)
    );

    // The preview runs the import itself, so its counts are what Import does.
    const preview = React.useMemo(
        () => importAmounts(template, save, file, nameField, mapping),
        [template, save, file, nameField, mapping]
    );

    const usedBy = new Map<string, string>();
    for (const [field, keys] of Object.entries(mapping)) {
        for (const key of keys) {
            usedBy.set(key, field);
        }
    }
    const targetLabel = (target: (typeof targets)[number]) =>
        target.variantLabel === undefined ? target.counter.label : `${target.counter.label} (${target.variantLabel})`;

    return (
        <Modal
            open
            title={t("amountImport.title")}
            okText={t("amountImport.apply")}
            okButtonProps={{ disabled: preview.setValues === 0 }}
            onCancel={onCancel}
            onOk={() => onApply(preview)}
            width={640}
        >
            <p>{t("amountImport.fileSummary", { file: fileName ?? "", count: file.rows.length })}</p>
            {targets.length === 0 ? (
                <Alert type="info" showIcon title={t("amountImport.noCounters")} />
            ) : (
                <Form layout="vertical">
                    <Form.Item label={t("amountImport.nameField")} extra={t("amountImport.nameFieldHelp")}>
                        <Select
                            aria-label={t("amountImport.nameField")}
                            value={nameField}
                            onChange={setNameField}
                            options={file.textFields.map(f => ({ value: f, label: f }))}
                        />
                    </Form.Item>
                    <Form.Item label={t("amountImport.numberFields")} extra={t("amountImport.numberFieldsHelp")}>
                        <div style={fieldGrid}>
                            {file.numberFields.map(field => (
                                <React.Fragment key={field}>
                                    <Tooltip title={field}>
                                        <span style={{ fontWeight: 600 }}>{toCamelCase(field)}</span>
                                    </Tooltip>
                                    <Select
                                        mode="multiple"
                                        allowClear
                                        aria-label={t("amountImport.targets", { field: toCamelCase(field) })}
                                        placeholder={t("amountImport.noTargets")}
                                        value={mapping[field] ?? []}
                                        onChange={keys => setMapping(m => ({ ...m, [field]: keys }))}
                                        optionFilterProp="label"
                                        options={targets.map(target => ({
                                            value: target.key,
                                            label: targetLabel(target),
                                            disabled: (usedBy.get(target.key) ?? field) !== field,
                                        }))}
                                    />
                                </React.Fragment>
                            ))}
                        </div>
                    </Form.Item>
                    <ImportPreview result={preview} rows={file.rows.length} />
                </Form>
            )}
        </Modal>
    );
};

/** The counts of what the import does and the names that match no item. */
const ImportPreview = ({ result, rows }: { result: AmountImportResult; rows: number }) => {
    const { t } = useTranslation();
    const notes = [
        t("amountImport.matched", { matched: result.matchedRows, rows }),
        result.cappedValues > 0 ? t("amountImport.capped", { count: result.cappedValues }) : undefined,
        result.ignoredValues > 0 ? t("amountImport.ignored", { count: result.ignoredValues }) : undefined,
        result.rowsWithoutName > 0 ? t("amountImport.withoutName", { count: result.rowsWithoutName }) : undefined,
    ].filter(n => n !== undefined);
    const unmatched = result.unmatchedNames;
    return (
        <Alert
            type={result.setValues === 0 || unmatched.length > 0 || notes.length > 1 ? "warning" : "info"}
            showIcon
            title={
                result.setValues > 0
                    ? t("amountImport.willSet", { count: result.changedItems, values: result.setValues })
                    : t("amountImport.nothingToSet")
            }
            description={
                <>
                    {notes.map(note => (
                        <div key={note}>{note}</div>
                    ))}
                    {unmatched.length > 0 && (
                        <div>
                            {t("amountImport.unmatched", { count: unmatched.length })}{" "}
                            <span>
                                {unmatched.slice(0, maxListedNames).join(", ")}
                                {unmatched.length > maxListedNames ? ", …" : ""}
                            </span>
                        </div>
                    )}
                </>
            }
        />
    );
};

/** Maps the number fields of an amount import file to counters, previews the import and applies it. */
const ImportAmountsDialog = ({ file, ...rest }: Props) =>
    file ? <ImportAmountsContent file={file} {...rest} /> : null;

export { ImportAmountsDialog };
