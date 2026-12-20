import type { ThemeConfig } from 'antd';

export const appTheme: ThemeConfig = {
  token: {
    colorPrimary: '#b91c1c',
    colorInfo: '#1d4ed8',
    colorSuccess: '#16a34a',
    colorWarning: '#d97706',
    colorError: '#dc2626',
    colorBgLayout: '#f4f5f7',
    colorBorderSecondary: '#e5e7eb',
    borderRadius: 6,
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  },
  components: {
    Layout: {
      headerBg: '#ffffff',
      siderBg: '#ffffff',
      bodyBg: '#f4f5f7',
    },
    Menu: {
      itemSelectedBg: '#fef2f2',
      itemSelectedColor: '#b91c1c',
      itemActiveBg: '#fef2f2',
    },
    Tabs: {
      inkBarColor: '#b91c1c',
      itemSelectedColor: '#b91c1c',
      itemHoverColor: '#991b1b',
    },
    Descriptions: {
      labelBg: '#fafafa',
    },
  },
};
