import { useEffect } from 'react';

export const serviceName = 'LoGeek';

// 画面名だけを入れる。投稿本文や表示名など、利用者が入力した情報はタブ名に出さない。
export function usePageTitle(screen: string | null) {
  useEffect(() => {
    if (screen !== null) document.title = screen + ' | ' + serviceName;
  }, [screen]);
}
