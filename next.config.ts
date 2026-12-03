import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Servidor Node autocontido, usado pela imagem Docker (o Dockerfile define BUILD_STANDALONE=1).
  output: process.env.BUILD_STANDALONE === '1' ? 'standalone' : undefined,
  // amqplib usa APIs nativas do Node (net/tls) e não deve ser empacotado.
  serverExternalPackages: ['amqplib'],
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // O dashboard tem ações destrutivas: impede que seja embutido em outro site (clickjacking).
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};

export default nextConfig;
