import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // www.온기.com/회원 으로도 회원 페이지가 열리게
  async rewrites() {
    return [
      { source: "/%ED%9A%8C%EC%9B%90", destination: "/member" },
      // www.온기.com/금액 → 서비스 금액
      { source: "/%EA%B8%88%EC%95%A1", destination: "/price" },
      // www.온기.com/출석 → 매장 태블릿 출석
      { source: "/%EC%B6%9C%EC%84%9D", destination: "/checkin" },
    ];
  },
};

export default nextConfig;
