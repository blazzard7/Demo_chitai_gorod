
const { Sequelize } = require('sequelize');
const sequelize = new Sequelize('chitaigorod', 'root', 'andreaee228258', {
  host: 'localhost',
  dialect: 'mysql',
  logging: false
});
module.exports = sequelize;