const mainsetLintStaged = {
  // NOTE: {--ignore-unknown}: a file Prettier can't parse (Dockerfile, an image,
  // a shell script) is left alone. Without it, it fails the commit.
  '*': ['prettier --write --ignore-unknown'],
};

export { mainsetLintStaged };
export default mainsetLintStaged;
