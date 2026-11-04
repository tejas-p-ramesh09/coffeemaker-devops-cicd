
# CoffeeMaker Staging Deployment

This directory contains the Ansible configuration used to deploy CoffeeMaker to a staging VM.

## Prerequisites

- Ansible installed on the control machine.
- The `community.docker` Ansible collection installed.
- SSH access to an Ubuntu VM with Python 3 and Docker installed.
- Permission to run Docker commands on the VM.
- Network access to Docker Hub.
- NC State VPN access when connecting from outside the campus network.

The staging VM runs the application in a Docker container on port 3000.

## Inventory Configuration

Copy the example inventory:

```bash
cp ansible/inventory/staging.ini.example ansible/inventory/staging.ini
```

Edit `ansible/inventory/staging.ini`:

```ini
[staging]
coffeemaker-staging ansible_host=YOUR_VM_HOSTNAME ansible_user=YOUR_VM_USERNAME
```

The local `staging.ini` file is excluded from Git. Do not store passwords or private keys in the inventory.

The staging variables are defined in `ansible/inventory/group_vars/staging.yml`.

## Verify Connectivity

From the repository root:

```bash
ansible -i ansible/inventory/staging.ini staging \
  -m ansible.builtin.ping -k
```

A successful result includes `"ping": "pong"`.

## Deploy CoffeeMaker

The Docker image is published to:

`jmuthuk/coffee-delivery-service`

Deploy a specific image using its full Git commit SHA:

```bash
ansible-playbook \
  -i ansible/inventory/staging.ini \
  ansible/playbooks/staging.yml \
  -e "coffeemaker_image_tag=<PUBLISHED_COMMIT_SHA>" \
  -k
```

Replace `<PUBLISHED_COMMIT_SHA>` with a tag that exists on Docker Hub.

The playbook rejects an empty tag or `latest`, pulls the selected image, and starts the `coffeemaker-staging` container.

## Deployment Validation

After starting the container, the playbook checks:

1. `GET /health` returns HTTP 200 and `status: ok`.
2. `GET /coffees` returns a nonempty menu.
3. `POST /order` successfully creates a test order and returns HTTP 201.
4. `GET /orders` contains the submitted order.

If a required check fails, Ansible exits with a nonzero status. A CI/CD workflow can use that exit status to stop the release.

The smoke tests create an order in the application's in-memory staging data.

## Verify the Container

Connect to the VM and run:

```bash
docker ps
```

The `coffeemaker-staging` container should be running and healthy, with port 3000 published.

## Repeatability

Running the playbook again with the same image and configuration should not recreate the container.

During testing, the deployment tasks completed without changes on a second run.

## Current Scope

This playbook provides staging deployment and validation. Automatic invocation from GitHub Actions, production blue-green deployment, and automated rollback are separate parts of the CI/CD pipeline.
