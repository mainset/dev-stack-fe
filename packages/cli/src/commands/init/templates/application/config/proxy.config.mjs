const proxyConfigByPath = {
  '/api-example/': {
    pathFilter: '/api-example/',
    target: process.env.API_REMOTE_URL,
    pathRewrite: { '^/api-example/': '/' },
    changeOrigin: true,
  },
};

export default proxyConfigByPath;
