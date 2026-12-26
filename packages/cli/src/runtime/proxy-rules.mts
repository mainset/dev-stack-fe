interface ProxyRule {
  target?: unknown;
  router?: unknown;
}

/**
 * The rules of a {proxyConfigByPath} that lead somewhere: with a {target} or a
 * {router}. The others are left out with a warning.
 * NOTE: a target usually comes from an environment variable, and the one a new
 * app or a colleague's machine doesn't have yet must not stop the server:
 * http-proxy-middleware throws on such a rule.
 */
function getActiveProxyRules<Rule extends ProxyRule>(
  proxyConfigByPath: Record<string, Rule>,
): Rule[] {
  return Object.entries(proxyConfigByPath)
    .filter(([rulePath, { target, router }]) => {
      const isActive = Boolean(target || router);

      if (!isActive) {
        console.warn(
          `[mainset cli] The proxy rule "${rulePath}" has no target, so it is off. Is an environment variable missing?`,
        );
      }

      return isActive;
    })
    .map(([, rule]) => rule);
}

export { getActiveProxyRules };
