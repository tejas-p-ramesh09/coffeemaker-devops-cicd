
// test/app.test.js

const request = require('supertest');
const chai = require('chai');
const app = require('../app'); // path to your app.js file

const expect = chai.expect;

describe('Coffee Delivery Service API', () => {
	describe('GET /health', () => {
		it('should return HTTP 200 with healthy status', async () => {
			const res = await request(app).get('/health');

			expect(res.status).to.equal(200);
			expect(res.body).to.deep.equal({ status: 'ok' });
		});
	});

	describe('GET /coffees', () => {
		it('should return a list of available coffees', (done) => {
			request(app)
				.get('/coffees')
				.end((err, res) => {
					expect(res.statusCode).to.equal(200);
					expect(res.body).to.be.an('array');
					done();
				});
		});
	});

	describe('POST /order', () => {
		it('should place an order', (done) => {
			request(app)
				.post('/order')
				.send({ coffeeId: 1, quantity: 2 })
				.end((err, res) => {
					expect(res.statusCode).to.equal(201);
					expect(res.body).to.be.an('object');
					expect(res.body).to.have.property('orderId');
					done();
				});
		});

		it('should return an error for invalid coffee ID', (done) => {
			request(app)
				.post('/order')
				.send({ coffeeId: 999, quantity: 2 })
				.end((err, res) => {
					expect(res.statusCode).to.equal(400);
					done();
				});
		});
	});

	describe('GET /orders', () => {
		it('should return a list of placed orders', (done) => {
			request(app)
				.get('/orders')
				.end((err, res) => {
					expect(res.statusCode).to.equal(200);
					expect(res.body).to.be.an('array');
					done();
				});
		});
	});

	describe('GET /metrics', () => {
		it('should expose Prometheus metrics', (done) => {
			request(app)
				.get('/metrics')
				.end((err, res) => {
					expect(res.statusCode).to.equal(200);
					expect(res.text).to.include('http_requests_total');
					done();
				});
		});
	});
});
