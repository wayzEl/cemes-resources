export default {
  presets: [
    ['@babel/preset-env', {targets: {node: 'current'}}],
    '@babel/preset-react',
    '@babel/preset-typescript',
  ],
  env: {
    test: {
      plugins: [
        ['babel-plugin-transform-vite-meta-env', {
          VITE_API_BASE_URL: '',
        }],
      ],
    },
  },
};
