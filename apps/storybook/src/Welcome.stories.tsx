import type { Meta, StoryObj } from '@storybook/react-vite';
import App from '../../web/src/App';

const meta = { title: 'Karno/Overview', component: App, parameters: { layout: 'fullscreen' } } satisfies Meta<typeof App>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
