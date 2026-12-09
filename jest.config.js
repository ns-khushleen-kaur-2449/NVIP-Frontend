// Jest for the unit tests (the app itself is built by Vite): jsdom, src/setupTests.js, resetMocks on, as the old
// Create React App setup ran it.
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  testMatch: ['<rootDir>/src/**/__tests__/**/*.{js,jsx}', '<rootDir>/src/**/*.{spec,test}.{js,jsx}'],
  setupFilesAfterEnv: ['<rootDir>/src/setupTests.js'],
  resetMocks: true,
  transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
  moduleNameMapper: {
    '\\.(css|less|scss)$': 'identity-obj-proxy',
    '\\.(png|jpe?g|gif|svg|webp|ico|woff2?|ttf)$': '<rootDir>/jest/fileStub.js',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^axios$': 'axios/dist/node/axios.cjs',
    // react-router 7 publishes through "exports"; use its CommonJS builds, as before.
    '^react-router-dom$': '<rootDir>/node_modules/react-router-dom/dist/index.js',
    '^react-router$': '<rootDir>/node_modules/react-router/dist/development/index.js',
    '^react-router/dom$': '<rootDir>/node_modules/react-router/dist/development/dom-export.js',
  },
};
