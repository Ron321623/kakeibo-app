import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages では https://<user>.github.io/<リポジトリ名>/ で配信されるため base を合わせる。
// 別名のリポジトリにする場合は環境変数 BASE_PATH で上書きできる。
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? (process.env.BASE_PATH ?? '/kakeibo-app/') : '/',
  plugins: [react()],
}));
