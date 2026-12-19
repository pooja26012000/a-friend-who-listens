// Loads the prompt text files for the Worker. Edit the .txt files, not this file.
// (Wrangler bundles .txt files as plain strings.)
import listening from './listening.txt';
import crisisCheck from './crisis_check.txt';
import sort from './sort.txt';
import sortMood from './sort_mood.txt';

export const prompts = { listening, crisisCheck, sort, sortMood };
