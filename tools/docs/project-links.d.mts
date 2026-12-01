/** Links derived from package.json. */
export interface ProjectLinks {
  readonly packageName: string;
  readonly siteUrl: string;
  readonly repoUrl: string;
  readonly npmUrl: string;
}

/** The package.json fields the links come from. */
export interface ProjectPackage {
  readonly name: string;
  readonly homepage: string;
  readonly repository: { readonly url: string };
}

export declare const projectLinks: (pkg: ProjectPackage) => ProjectLinks;
