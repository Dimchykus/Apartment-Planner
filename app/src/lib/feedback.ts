/** Where "Send feedback" leads: a form, a Telegram chat or mailto:. Without VITE_FEEDBACK_URL it is the list of issues of the project. */
export const FEEDBACK_URL: string = import.meta.env?.VITE_FEEDBACK_URL || 'https://github.com/Dimchykus/Apartment-Planner/issues/new'
