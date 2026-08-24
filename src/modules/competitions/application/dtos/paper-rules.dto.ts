export interface DigitCompositionGroup {
  digits: number;
  count: number;
  min: number;
  max: number;
}

export interface CompositionPattern {
  id: string;
  name?: string;
  groups: DigitCompositionGroup[];
}

export interface DigitComposition {
  mode?: "uniform" | "mixed" | "model" | "custom";
  uniformDigitType?: number;
  groups?: DigitCompositionGroup[];
  patterns?: CompositionPattern[];
  patternSelection?: "random" | "model" | "custom";
  customPatternWeights?: number[];
  customRowDigits?: number[];
  modelGroups?: DigitCompositionGroup[];
}

export interface QuestionPaperConfig {
  id: string;
  name: string;
  sections: PaperSectionRule[];
}

export interface PaperSectionRule {
  id: string;
  name: string;
  type: "Mental/Zhusuan" | "Multiplication" | "Division";
  questions: number;
  rows: number;
  time: string;
  ops: string[];
  numType: string;
  minRange: number;
  maxRange: number;
  startWith: string;
  firstOperandDigits: string;
  secondOperandDigits: string;
  minFirstOperand: string;
  maxFirstOperand: string;
  minSecondOperand: string;
  maxSecondOperand: string;
  dividendDigits: string;
  divisorDigits: string;
  minDividend: string;
  maxDividend: string;
  minDivisor: string;
  maxDivisor: string;
  remainderRule: string;
  opPattern: "Random" | "Model Paper Pattern" | "Custom";
  customPattern: string;
  firstNumberSign: "Positive" | "Negative" | "Either" | "Model Paper Pattern";
  followingNumbersSign: "Positive Only" | "Negative Only" | "Positive / Negative" | "Model Paper Pattern";
  negFreq: string;
  ruleSource: "model" | "override";
  modelQuestions: number;
  modelRows: number;
  modelTime: string;
  digitComposition?: DigitComposition;
  digitPositionPattern?: "random" | "model" | "fixed" | "custom";
  fixedDigitPositions?: number[];
  customDigitPositions?: number[];
  operationPattern?: "random" | "model" | "custom";
  customOperationPattern?: string;
  negativeFrequency?: string;
  negativeFrequencyPercent?: number;
  modelDigitComposition?: DigitComposition;
  modelDigitPositionPattern?: "random" | "model" | "fixed" | "custom";
  modelFixedDigitPositions?: number[];
  modelOperationPattern?: "random" | "model" | "custom";
  modelCustomOperationPattern?: string;
  multiplication?: {
    firstOperandDigits?: string;
    secondOperandDigits?: string;
    minFirstOperand?: string;
    maxFirstOperand?: string;
    minSecondOperand?: string;
    maxSecondOperand?: string;
  };
  division?: {
    dividendDigits?: string;
    divisorDigits?: string;
    minDividend?: string;
    maxDividend?: string;
    minDivisor?: string;
    maxDivisor?: string;
    remainderRule?: string;
  };
}

export interface PaperRulesConfig {
  paperName?: string;
  paperType?: string;
  status?: string;
  description?: string;
  paperTime?: number;
  sameTime?: boolean;
  negativeAllowed?: string;
  zeroAllowed?: string;
  startingNumber?: string;
  calculationType?: string;
  numberSystem?: string;
  answerType?: string;
  showAnswerColumn?: boolean;
  shuffleQuestions?: boolean;
  shuffleRows?: boolean;
  allowDuplicates?: boolean;
  sections?: PaperSectionRule[];
  questionPapers?: QuestionPaperConfig[];
  globalOps?: string[];
  globalNumType?: string;
  minVal?: number;
  maxVal?: number;
  answerRule?: string;
  minAnswer?: number;
  maxAnswer?: number;
  repeatedNumbers?: string;
  sequenceRule?: string;
  carryBorrow?: string;
  firstOperandDigits?: string;
  secondOperandDigits?: string;
  dividendDigits?: string;
  divisorDigits?: string;
  remainderRule?: string;
  ruleVersion?: number;
  generatedAt?: string;
  questionsGeneratedAt?: string;
  questionsGeneratedFromRuleVersion?: number;
}

export interface SectionGenerationFailure {
  sectionId: string;
  sectionName: string;
  expected: number;
  generated: number;
  reason: string;
}
