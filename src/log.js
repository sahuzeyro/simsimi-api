import chalk from "chalk";

export function sim(data) {
  console.log(chalk.bold.hex("#0C7A5F")("[ SIM ] ") + chalk.bold.hex("#93EDD7")(data))
}

export function teach(data) {
  console.log(chalk.bold.hex("#6719B0")("[ TEACH ] ") + chalk.bold.hex("#BA89E8")(data))
}

export function logg(data) {
  console.log(chalk.bold.hex("#BDA417")("[ IMRAN ] ") + chalk.bold.hex("#E8D7A5")(data))
}