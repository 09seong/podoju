import './style.css';

export const metadata = { title: '포도주 · 오늘의 메뉴', description: '집에 있는 재료와 장보기 예산으로 오늘의 메뉴를 찾아보세요.' };

export default function Layout({ children }) {
  return <html lang="ko"><body>{children}</body></html>;
}
