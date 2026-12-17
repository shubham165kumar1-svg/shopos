// Vercel Serverless Function Entrypoint for SHOPOS
const { handleRequest } = require('../backend/src/server');

module.exports = async function handler(req, res) {
    return handleRequest(req, res);
};
