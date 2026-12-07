/*********************************************************************************************************************
 *  Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.                                           *
 *                                                                                                                    *
 *  Licensed under the Apache License, Version 2.0 (the "License"). You may not use this file except in compliance    *
 *  with the License. A copy of the License is located at                                                             *
 *                                                                                                                    *
 *      http://www.apache.org/licenses/LICENSE-2.0                                                                    *
 *                                                                                                                    *
 *  or in the 'license' file accompanying this file. This file is distributed on an 'AS IS' BASIS, WITHOUT WARRANTIES *
 *  OR CONDITIONS OF ANY KIND, express or implied. See the License for the specific language governing permissions    *
 *  and limitations under the License.                                                                                *
 *********************************************************************************************************************/

const expect = require('chai').expect;
const path = require('path');
const { mockClient } = require('aws-sdk-client-mock');
const { DynamoDBDocumentClient, GetCommand } = require('@aws-sdk/lib-dynamodb');
const { LambdaClient, InvokeCommand } = require('@aws-sdk/client-lambda');

const lambda = require('../index.js');

describe('#PROFILER::', () => {
    process.env.ErrorHandler = 'error_handler';

    const _event = {
        guid: '12345678'
    };

    const _tmpl_event = {
        guid: '12345678',
        jobTemplate: 'customTemplate'
    };

    const data = {
        Item: {
            guid: '12345678',
            srcMediainfo: JSON.stringify({video: [{ "height": 720, "width": 1280 }], filename: 'video.mp4'}),
            jobTemplate_2160p: 'tmpl1',
            jobTemplate_1080p: 'tmpl2',
            jobTemplate_720p: 'tmpl3',
            frameCapture: true
        }
    };
    const dynamoDBDocumentClientMock = mockClient(DynamoDBDocumentClient);
    const lambdaClientMock = mockClient(LambdaClient);

    afterEach(() => dynamoDBDocumentClientMock.reset());

    it('should return "SUCCESS" on profile set', async () => {
        dynamoDBDocumentClientMock.on(GetCommand).resolves(data);

        const response = await lambda.handler(_event);
        expect(response.jobTemplate).to.equal('tmpl3');
        expect(response.frameCaptureHeight).to.equal(720);
        expect(response.frameCaptureWidth).to.equal(1280);
        expect(response.isCustomTemplate).to.be.false;
    });

    it('should return "SUCCESS" using a custom template', async () => {
        dynamoDBDocumentClientMock.on(GetCommand).resolves(data);

        const response = await lambda.handler(_tmpl_event);
        expect(response.jobTemplate).to.equal('customTemplate');
        expect(response.frameCaptureHeight).to.equal(720);
        expect(response.frameCaptureWidth).to.equal(1280);
        expect(response.isCustomTemplate).to.be.true;
    });

    const withFilename = (filename) => ({
        Item: { ...data.Item, srcMediainfo: JSON.stringify({ video: [{ height: 720, width: 1280 }], filename }) }
    });

    it('should set destPathPreserved from a nested input key', async () => {
        dynamoDBDocumentClientMock.on(GetCommand).resolves(withFilename('a/b/clip.mp4'));

        const response = await lambda.handler(_event);
        expect(response.destPathPreserved).to.equal('a/b/clip');
    });

    it('should set destPathPreserved without a leading slash for a bucket-root input', async () => {
        dynamoDBDocumentClientMock.on(GetCommand).resolves(withFilename('clip.mp4'));

        const response = await lambda.handler(_event);
        expect(response.destPathPreserved).to.equal('clip');
    });

    it('should keep repeated slashes so distinct input keys get distinct output folders', async () => {
        dynamoDBDocumentClientMock.on(GetCommand).resolves(withFilename('a//b/clip.mp4'));

        const response = await lambda.handler(_event);
        expect(response.destPathPreserved).to.equal('a//b/clip');
    });

    it('should fall back to srcVideo when mediainfo has no filename', async () => {
        dynamoDBDocumentClientMock.on(GetCommand).resolves({
            Item: { ...withFilename(undefined).Item, srcVideo: 'a/b/clip.mp4' }
        });

        const response = await lambda.handler(_event);
        expect(response.destPathPreserved).to.equal('a/b/clip');
    });

    it('should return "DB ERROR" when db get fails', async () => {
        dynamoDBDocumentClientMock.on(GetCommand).rejects('DB ERROR');
        lambdaClientMock.on(InvokeCommand).resolves();

        await lambda.handler(_event).catch(err => {
            expect(err.toString()).to.equal('Error: DB ERROR');
        });
    });
});
