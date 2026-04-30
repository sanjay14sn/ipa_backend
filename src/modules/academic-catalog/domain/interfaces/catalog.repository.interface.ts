/** Ports for program/stream/level persistence — implemented by Sequelize repositories. */
export interface ICatalogReadPort {
  programExists(id: number): Promise<boolean>;
}
