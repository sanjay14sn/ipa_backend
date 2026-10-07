const { Sequelize, DataTypes, Model } = require('@sequelize/core');
const { SqliteDialect } = require('@sequelize/sqlite3');

const sequelize = new Sequelize({ dialect: SqliteDialect, storage: ':memory:', logging: false });

class Counter extends Model {}
Counter.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  scope: DataTypes.STRING,
  key: DataTypes.STRING,
  value: DataTypes.INTEGER,
}, { sequelize, tableName: 'counters', timestamps: false });

async function run() {
  await sequelize.sync();
  
  const [counter] = await Counter.findOrCreate({
    where: { scope: 'test', key: 'test' },
    defaults: { value: 0 },
  });
  
  await counter.increment('value', { by: 1 });
  
  console.log("After increment, counter.value in memory is:", counter.value);
  
  const fresh = await Counter.findByPk(counter.id);
  console.log("Fresh from DB:", fresh.value);
}
run();
