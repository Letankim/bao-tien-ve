export interface AndroidBankPackage {
  packageName: string;
  applicationName: string;
}

export const VN_BANK_ANDROID_PACKAGES: AndroidBankPackage[] = [
  { packageName: 'com.VCB', applicationName: 'VCB Digibank' },
  { packageName: 'com.mbmobile', applicationName: 'MB Bank' },
  { packageName: 'vn.com.techcombank.bb.app', applicationName: 'Techcombank Mobile' },
  { packageName: 'com.vnpay.bidv', applicationName: 'BIDV SmartBanking' },
  { packageName: 'mobile.acb.com.vn', applicationName: 'ACB ONE' },
  { packageName: 'com.vnpay.vpbankonline', applicationName: 'VPBank NEO' },
  { packageName: 'com.tpb.mb.gprsandroid', applicationName: 'TPBank Mobile' },
  { packageName: 'com.mservice.momotransfer', applicationName: 'MoMo' },
  { packageName: 'com.vietinbank.ipay', applicationName: 'VietinBank iPay' },
  { packageName: 'com.sacombank.ewallet', applicationName: 'Sacombank Pay' },
  { packageName: 'com.vnpay.Agribank3g', applicationName: 'Agribank Plus' },
  { packageName: 'vn.com.ocb.awe', applicationName: 'OCB OMNI' },
  { packageName: 'com.vnpay.hdbank', applicationName: 'HDBank' },
];

export function slugifyFilename(input: string): string {
  const normalized = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return normalized || 'shop';
}

export interface MacroDroidTemplateParams {
  shopName: string;
  endpointUrl: string;
  apiKey: string;
}

export function buildMacroDroidTemplate(params: MacroDroidTemplateParams): Record<string, unknown> {
  const { shopName, endpointUrl, apiKey } = params;
  const packageList = VN_BANK_ANDROID_PACKAGES.map((p) => p.packageName);
  const appNameList = VN_BANK_ANDROID_PACKAGES.map((p) => p.applicationName);

  const jsonBody = JSON.stringify({
    app: '{not_app_name}',
    title: '{not_title}',
    body: '{notification}',
  });

  return {
    exportFormat: 1,
    macro: {
      m_name: `3DO Money - ${shopName}`,
      m_description:
        'Tự động gửi thông báo biến động số dư ngân hàng về 3DO Money (by 3DO TECH). Đã điền sẵn URL và API Key.',
      m_category: '3DO Money',
      m_enabled: true,
      m_isOrCondition: false,
      m_GUID: -Math.abs(Date.now() % 1_000_000_000),
      m_triggerList: [
        {
          m_classType: 'NotificationTrigger',
          m_option: 0,
          m_applicationNameList: appNameList,
          m_packageNameList: packageList,
          m_excludeApps: false,
          m_ignoreOngoing: true,
          m_ignoreEmptyText: true,
          m_exactMatch: false,
          m_enableRegex: false,
          m_textContent: '',
          m_constraintList: [],
          m_comment: 'Lắng nghe thông báo từ các ứng dụng ngân hàng Việt Nam',
        },
      ],
      m_actionList: [
        {
          m_classType: 'HttpRequestAction',
          m_comment: `Gửi biến động số dư tới ${endpointUrl}`,
          requestConfig: {
            urlToOpen: endpointUrl,
            requestType: 1, // POST
            contentType: 'application/json',
            contentBodySource: 0,
            contentBodyText: jsonBody,
            basicAuthEnabled: false,
            clientCertEnabled: false,
            followRedirects: true,
            allowAnyCertificate: false,
            saveReturnCodeToVariable: false,
            saveResponseToVariable: false,
            blockNextAction: false,
            requestTimeOutSeconds: 15,
            headerParams: [
              { paramName: 'Content-Type', paramValue: 'application/json' },
              { paramName: 'x-api-key', paramValue: apiKey },
            ],
            queryParams: [],
          },
          m_constraintList: [],
        },
      ],
      m_constraintList: [],
    },
  };
}
