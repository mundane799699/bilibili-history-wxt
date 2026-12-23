import { BILI_CDN_DOMAINS } from "./biliAudio";

export const BILI_SEARCH_URL = "https://api.bilibili.com/x/web-interface/search/type";

/** 每条规则首次使用时单独注册，并发请求等待同一次注册完成。 */
function createHeaderRule(
  id: number,
  priority: number,
  origin: string,
  target: { urlFilter: string } | { requestDomains: string[] },
  resourceTypes: ("xmlhttprequest" | "media")[],
) {
  let ruleReady: Promise<void> | undefined;
  return () => {
    if (ruleReady) return ruleReady;
    const dnr = browser.declarativeNetRequest;
    if (!dnr?.updateSessionRules) return;

    const rule = {
      id,
      priority,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "origin", operation: "set", value: origin },
          { header: "referer", operation: "set", value: origin },
        ],
      },
      condition: {
        ...target,
        // 本地加载、商店安装和 Firefox 的扩展域名可能不同。
        initiatorDomains: [new URL(browser.runtime.getURL("/")).hostname],
        resourceTypes,
        requestMethods: ["get"],
      },
    } as Browser.declarativeNetRequest.Rule;

    ruleReady = dnr.updateSessionRules({ removeRuleIds: [id], addRules: [rule] }).catch((error) => {
      ruleReady = undefined;
      console.warn(`注册 B 站请求头规则 ${id} 失败，将直接请求:`, error);
    });
    return ruleReady;
  };
}

export const ensureBiliStreamRule = createHeaderRule(
  2,
  2,
  "https://www.bilibili.com",
  { requestDomains: BILI_CDN_DOMAINS },
  ["xmlhttprequest", "media"],
);

export const ensureBiliSearchRule = createHeaderRule(
  8,
  4,
  "https://search.bilibili.com",
  { urlFilter: `|${BILI_SEARCH_URL}^` },
  ["xmlhttprequest"],
);
