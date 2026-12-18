import { envConfig } from "../../shared/envValues";

/** Starting to sign in is the app's own route, which sends the browser to the API. */
export const logInPath = "/login";

/** Signing up is a page of the API, which is where passwords are only ever typed. */
export const signUpUrl = `${envConfig.AUTH_SERVER}/register`;
