export const SITE_KINDS = {
  site: 'Website',
  website: 'Simple HTML',
  react: 'React',
};

/** Whether a Code node making `format`, its run `status` and the file it
    shows (`file`), is changed with the Design tab's agent: a Website,
    Simple HTML or React app once its page is made (its Edit with agent). */
export const editsWithAgent = (format, status, file) =>
  Object.hasOwn(SITE_KINDS, format || '') && status === 'done' && !!file;
