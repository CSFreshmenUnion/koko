import { trStudio } from "@/wab/client/i18n-source";
import { showTemporaryPrompt } from "@/wab/client/components/quick-modals";
import Button from "@/wab/client/components/widgets/Button";
import { Modal } from "@/wab/client/components/widgets/Modal";
import Textbox from "@/wab/client/components/widgets/Textbox";
import { joinReactNodes } from "@/wab/commons/components/ReactUtil";
import {
  Component,
  ComponentDataQuery,
  ComponentServerQuery,
  Param,
  Site,
} from "@/wab/shared/model/classes";
import { Form } from "antd";
import { useStudioI18n } from "@/wab/client/i18n";
import { computed } from "mobx";
import { useLocalStore, useObserver } from "mobx-react";
import React from "react";

export interface ExtractComponentResponse {
  name: string;
}

export async function promptExtractComponent(props: {
  site: Site;
  containingComponent: Component;
  linkedParams: Param[];
  queriesToCreateProps: ReadonlyArray<ComponentDataQuery>;
  serverQueriesToCreateProps: ReadonlyArray<ComponentServerQuery>;
}) {
  return showTemporaryPrompt<ExtractComponentResponse>((onSubmit, onCancel) => (
    <Modal
      title={trStudio("Create new component")}
      footer={null}
      visible={true}
      onCancel={() => onCancel()}
    >
      <ExtractComponentForm
        site={props.site}
        containingComponent={props.containingComponent}
        linkedParams={props.linkedParams}
        queriesToCreateProps={props.queriesToCreateProps}
        serverQueriesToCreateProps={props.serverQueriesToCreateProps}
        onSubmit={(resp) => onSubmit(resp)}
        onCancel={() => onCancel()}
      />
    </Modal>
  ));
}

export function ExtractComponentForm(props: {
  site: Site;
  containingComponent: Component;
  linkedParams: Param[];
  queriesToCreateProps: ReadonlyArray<ComponentDataQuery>;
  serverQueriesToCreateProps: ReadonlyArray<ComponentServerQuery>;
  onSubmit: (resp: ExtractComponentResponse) => void;
  onCancel: () => void;
}) {
  const { t } = useStudioI18n();
  const {
    containingComponent,
    linkedParams,
    queriesToCreateProps,
    serverQueriesToCreateProps,
  } = props;

  const resp = useLocalStore<ExtractComponentResponse>(() => ({
    name: "",
    resurfaceParams: false,
  }));

  const validateName = (name: string) => {
    if (!name.trim()) {
      return undefined;
    }

    return undefined;
  };

  const errors = computed(() => ({
    name: validateName(resp.name),
  }));

  return useObserver(() => (
    <Form
      onFinish={(_e) => {
        if (resp.name && !errors.get().name) {
          props.onSubmit(resp);
        }
      }}
      layout="horizontal"
      data-test-id="extract-component-form"
    >
      <Form.Item
        label={t("editor.modal.extractComponent.name")}
        validateStatus={errors.get().name ? "error" : undefined}
        help={errors.get().name}
      >
        <Textbox
          onChange={(e) => (resp.name = e.target.value)}
          value={resp.name}
          autoFocus={true}
          placeholder={t("editor.modal.extractComponent.placeholder")}
          data-test-id="extract-component-name"
          styleType={["bordered"]}
        />
      </Form.Item>
      {(linkedParams.length > 0 ||
        queriesToCreateProps.length > 0 ||
        serverQueriesToCreateProps.length > 0) &&
        !!containingComponent.name && (
          <div className="mb-xlg">
            {t("editor.modal.extractComponent.props")}{" "}
            {joinReactNodes(
              [
                ...linkedParams.map((s) => (
                  <code key={s.variable.name}>{s.variable.name}</code>
                )),
                ...queriesToCreateProps.map((q) => (
                  <code key={q.name}>{q.name}</code>
                )),
                ...serverQueriesToCreateProps.map((q) => (
                  <code key={q.name}>{q.name}</code>
                )),
              ],
              ", ",
            )}
            .
          </div>
        )}
      <Form.Item>
        <Button
          className="mr-sm"
          type="primary"
          htmlType="submit"
          onClick={() => props.onSubmit(resp)}
          disabled={!resp.name || !!errors.get().name}
        >
          {t("editor.modal.extractComponent.create")}
        </Button>
        <Button onClick={() => props.onCancel()}>{t("editor.action.cancel")}</Button>
      </Form.Item>
    </Form>
  ));
}
