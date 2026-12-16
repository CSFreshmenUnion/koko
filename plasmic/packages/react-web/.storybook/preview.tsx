import React from "react";
import { MantineProvider } from "@mantine/core";
import "@mantine/core/styles.css";

export const decorators = [
  (Story: () => JSX.Element) => (
    <MantineProvider>
      <Story />
    </MantineProvider>
  ),
];

export const parameters = {
  actions: { argTypesRegex: "^on[A-Z].*" },
  controls: {
    matchers: {
      color: /(background|color)$/i,
      date: /Date$/,
    },
  },
};
