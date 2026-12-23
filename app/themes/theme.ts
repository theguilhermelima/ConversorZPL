export const themeStorageKey = 'conversorzpl-theme'

export const themeBootstrapScript = `(function(){try{var saved=localStorage.getItem(${JSON.stringify(themeStorageKey)});var theme=saved==="dark"||saved==="light"?saved:window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=theme}catch(e){document.documentElement.dataset.theme="light"}})()`
