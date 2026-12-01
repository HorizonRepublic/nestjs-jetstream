/**
 * Project links derived from the root package.json, the one place they are written.
 *
 * @param {{ name: string, homepage: string, repository: { url: string } }} pkg
 */
export const projectLinks = (pkg) => {
  const repoUrl = pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');

  return {
    packageName: pkg.name,
    siteUrl: new URL(pkg.homepage).origin,
    repoUrl,
    npmUrl: `https://www.npmjs.com/package/${pkg.name}`,
  };
};
