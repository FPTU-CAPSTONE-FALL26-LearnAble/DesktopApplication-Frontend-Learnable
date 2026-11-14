import type { ExamQuestion } from "@shared/domain/exam";

/** English introductory-computing content for the ten-question exam-day demo. */
export const demoQuestions: ExamQuestion[] = [
  {
    id: "q1", kind: "single", stemLang: "en",
    stem: "Which device is used to type text into a computer?",
    options: [
      { id: "a", letter: "A", text: "Monitor" },
      { id: "b", letter: "B", text: "Keyboard" },
      { id: "c", letter: "C", text: "Speaker" },
      { id: "d", letter: "D", text: "Printer" },
    ],
  },
  {
    id: "q2", kind: "single", stemLang: "en",
    stem: "Which computer component carries out program instructions?",
    options: [
      { id: "a", letter: "A", text: "Processor" },
      { id: "b", letter: "B", text: "Monitor" },
      { id: "c", letter: "C", text: "Keyboard" },
      { id: "d", letter: "D", text: "Printer" },
    ],
  },
  {
    id: "q3", kind: "single", stemLang: "en",
    stem: "Which of these is an operating system?",
    options: [
      { id: "a", letter: "A", text: "HDMI" },
      { id: "b", letter: "B", text: "USB" },
      { id: "c", letter: "C", text: "Wi-Fi" },
      { id: "d", letter: "D", text: "Windows" },
    ],
  },
  {
    id: "q4", kind: "single", stemLang: "en",
    stem: "What is the main purpose of a folder?",
    options: [
      { id: "a", letter: "A", text: "Increase screen brightness" },
      { id: "b", letter: "B", text: "Play audio" },
      { id: "c", letter: "C", text: "Organize files" },
      { id: "d", letter: "D", text: "Charge a computer" },
    ],
  },
  {
    id: "q5", kind: "single", stemLang: "en",
    stem: "Which application is used to visit websites?",
    options: [
      { id: "a", letter: "A", text: "Calculator" },
      { id: "b", letter: "B", text: "Web browser" },
      { id: "c", letter: "C", text: "Text editor" },
      { id: "d", letter: "D", text: "File manager" },
    ],
  },
  {
    id: "q6", kind: "single", stemLang: "en",
    stem: "An unexpected email asks for your password. What should you do?",
    options: [
      { id: "a", letter: "A", text: "Reply with your password" },
      { id: "b", letter: "B", text: "Forward it to friends" },
      { id: "c", letter: "C", text: "Open every link" },
      { id: "d", letter: "D", text: "Report it without sharing your password" },
    ],
  },
  {
    id: "q7", kind: "single", stemLang: "en",
    stem: "Why should you back up important files?",
    options: [
      { id: "a", letter: "A", text: "To keep a copy if the originals are lost" },
      { id: "b", letter: "B", text: "To make the screen brighter" },
      { id: "c", letter: "C", text: "To remove the need for passwords" },
      { id: "d", letter: "D", text: "To increase speaker volume" },
    ],
  },
  {
    id: "q8", kind: "single", stemLang: "en",
    stem: "What is a variable used for in a program?",
    options: [
      { id: "a", letter: "A", text: "Displaying every error" },
      { id: "b", letter: "B", text: "Connecting a power cable" },
      { id: "c", letter: "C", text: "Storing a value" },
      { id: "d", letter: "D", text: "Printing a paper document" },
    ],
  },
  {
    id: "q9", kind: "single", stemLang: "en",
    stem: "What is a loop used for in a program?",
    options: [
      { id: "a", letter: "A", text: "Naming a file" },
      { id: "b", letter: "B", text: "Repeating instructions" },
      { id: "c", letter: "C", text: "Changing the keyboard layout" },
      { id: "d", letter: "D", text: "Shutting down a monitor" },
    ],
  },
  {
    id: "q10", kind: "single", stemLang: "en",
    stem: "A program starts with a value of 3 and adds 2. What is the new value?",
    options: [
      { id: "a", letter: "A", text: "1" },
      { id: "b", letter: "B", text: "2" },
      { id: "c", letter: "C", text: "3" },
      { id: "d", letter: "D", text: "5" },
    ],
  },
];

/** The multiple-response question the simulator's mixed paper adds after the ten single-choice questions. */
export const demoMultipleResponseQuestion: ExamQuestion = {
  id: "q11", kind: "multiple", stemLang: "en",
  stem: "Which of these are input devices? Select all that apply.",
  options: [
    { id: "a", letter: "A", text: "Keyboard" },
    { id: "b", letter: "B", text: "Monitor" },
    { id: "c", letter: "C", text: "Mouse" },
    { id: "d", letter: "D", text: "Speaker" },
  ],
};
