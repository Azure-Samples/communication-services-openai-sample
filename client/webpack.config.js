// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.
const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const ESLintPlugin = require('eslint-webpack-plugin');

// The server's browser API. Keep the port in sync with LOCAL_API_PORT in server/src/constants.ts.
const LOCAL_API_URL = 'http://127.0.0.1:8081';

module.exports = (env, argv) => {
  const isProduction = argv.mode === 'production';

  return {
    mode: argv.mode || 'development',
    entry: './src/index.tsx',
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: 'build.js'
    },
    devtool: isProduction ? 'source-map' : 'inline-source-map',
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          loader: 'ts-loader',
          options: {
            transpileOnly: true
          },
          exclude: /dist/
        },
        {
          test: /\.css$/i,
          use: ['style-loader', 'css-loader']
        },
        {
          test: /\.svg$/,
          use: ['@svgr/webpack', 'url-loader']
        },
        {
          test: /\.(png|jpg|jpeg|gif|ico)$/,
          type: 'asset/resource'
        }
      ]
    },
    resolve: {
      extensions: ['.tsx', '.ts', '.js', '.jsx']
    },
    devServer: {
      static: {
        directory: path.join(__dirname, 'public')
      },
      compress: true,
      // The proxy below reaches the browser API, so only this machine and a private Codespaces port may use it.
      host: '127.0.0.1',
      port: 3000,
      hot: true,
      client: {
        webSocketURL: 'auto://0.0.0.0:0/ws'
      },
      allowedHosts: ['localhost', '.app.github.dev'],
      historyApiFallback: true,
      proxy: {
        '/api': {
          target: LOCAL_API_URL,
          changeOrigin: true,
          // The proxy does not close the agent status stream by itself when the page does
          onProxyReq: (proxyReq, req, res) => res.on('close', () => proxyReq.destroy())
        },
        '/token': { target: LOCAL_API_URL, changeOrigin: true },
        '/joinGroupCallWithAutomation': { target: LOCAL_API_URL, changeOrigin: true }
      }
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: './public/index.html',
        favicon: './public/favicon.ico'
      }),
      new ESLintPlugin({
        extensions: ['js', 'jsx', 'ts', 'tsx'],
        exclude: 'node_modules',
        fix: true
      })
    ],
    performance: {
      hints: isProduction ? 'warning' : false,
      maxEntrypointSize: 512000,
      maxAssetSize: 512000
    }
  };
};
